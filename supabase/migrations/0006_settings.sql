-- The GST rate and late times, chosen by each restaurant's managers.
--
-- Every order keeps the GST rate it was started with, so a new rate never changes a bill that
-- is already open or paid. Orders from before this have no rate of their own, and used 5%.

alter table public.restaurants
  -- Hundredths of a percent: 500 is 5%. Half is CGST and half is SGST.
  add column gst integer not null default 500 check (gst between 0 and 4000 and gst % 50 = 0),
  add column warning_minutes integer not null default 10 check (warning_minutes >= 1),
  add column late_minutes integer not null default 20 check (late_minutes <= 180),
  add constraint late_after_warning check (late_minutes > warning_minutes);

create function public.save_settings(new_gst integer, new_warning integer, new_late integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.managed_restaurant();
  now_at bigint;
begin
  if new_gst is null or new_gst not between 0 and 4000 or new_gst % 50 <> 0 then
    raise exception 'GST must be between 0%% and 40%%, in steps of 0.5%%.';
  end if;
  if new_warning is null or new_late is null or new_warning < 1 or new_late > 180 or new_late <= new_warning then
    raise exception 'The late time must be longer than the warning time, and at most 180 minutes.';
  end if;
  update public.restaurants
  set gst = new_gst, warning_minutes = new_warning, late_minutes = new_late, revision = revision + 1
  where id = here returning revision into now_at;
  -- Tells every device, as any other change does.
  insert into public.pulses as p (restaurant_id, revision) values (here, now_at)
  on conflict (restaurant_id) do update set revision = excluded.revision;
end $$;
revoke execute on function public.save_settings(integer, integer, integer) from public, anon;
grant execute on function public.save_settings(integer, integer, integer) to authenticated;

/* As in 0002, with the settings. */
create or replace function public.load_changes(since bigint) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  here uuid := private.my_restaurant();
  day_ago numeric := (extract(epoch from now()) - 86400) * 1000;
begin
  if here is null then
    raise exception 'You no longer have access to this restaurant.' using errcode = 'P0002';
  end if;
  return (
    select jsonb_build_object(
      'revision', r.revision,
      'nextOrderNumber', r.next_order_number,
      'settings', jsonb_build_object('gst', r.gst, 'warningMinutes', r.warning_minutes, 'lateMinutes', r.late_minutes),
      'records', (
        select coalesce(
          jsonb_agg(jsonb_build_object('kind', c.kind, 'id', c.id, 'data', c.data, 'version', c.version) order by c.position),
          '[]'::jsonb
        )
        from public.records c
        where c.restaurant_id = here
          and c.version > since
          and (since > 0 or (c.data is not null and coalesce((c.data -> 'closed' ->> 'at')::numeric, day_ago) >= day_ago))
      )
    )
    from public.restaurants r where r.id = here
  );
end $$;

/* As in 0004, and an order must start with the restaurant's current GST rate and keep it.
   A device that has not heard of a new rate gets null, catches up and tries again. */
create or replace function public.save_changes(save_id uuid, changes jsonb, number_from integer, number_to integer)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.my_restaurant();
  who public.staff_role;
  now_at bigint;
  next_number integer;
  gst_now integer;
  change record;
  old public.records;
begin
  -- One save at a time per restaurant.
  select revision, next_order_number, gst into now_at, next_number, gst_now
  from public.restaurants where id = here for update;
  -- Read after the lock, so a role taken away a moment ago counts.
  select role into who from public.members where user_id = (select auth.uid()) and restaurant_id = here;
  if who is null then
    raise exception 'You no longer have access to this restaurant.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.saves s where s.restaurant_id = here and s.id = save_id) then
    return now_at;
  end if;

  if number_to <> number_from then
    if next_number <> number_from then
      return null;
    end if;
    if who = 'kitchen' or number_to <> number_from + 1 then
      raise exception 'Your role cannot do this.';
    end if;
  end if;

  -- Check everything before writing anything.
  for change in
    select * from jsonb_to_recordset(changes) as c (kind public.record_kind, id text, version bigint, data jsonb)
  loop
    select * into old from public.records r
    where r.restaurant_id = here and r.kind = change.kind and r.id = change.id;
    if coalesce(old.version, 0) <> change.version then
      return null;
    end if;
    if nullif(change.data, 'null'::jsonb) is not null and change.data ->> 'id' is distinct from change.id then
      raise exception 'This change is not valid.';
    end if;
    if change.kind = 'order' and nullif(change.data, 'null'::jsonb) is not null then
      if old.version is null then
        if change.data -> 'gst' is null and gst_now <> 500 then
          raise exception 'Refresh this page first. The GST rate has changed.';
        elsif coalesce((change.data ->> 'gst')::integer, 500) <> gst_now then
          return null;
        end if;
      elsif old.data is not null and old.data -> 'gst' is distinct from change.data -> 'gst' then
        raise exception 'The GST rate of an order cannot be changed.';
      end if;
    end if;
    if private.may_change(who, change.kind, old.data, nullif(change.data, 'null'::jsonb)) is not true then
      raise exception 'Your role cannot do this.';
    end if;
  end loop;

  now_at := now_at + 1;
  insert into public.records as r (restaurant_id, kind, id, data, version)
  select here, (c.item ->> 'kind')::public.record_kind, c.item ->> 'id', nullif(c.item -> 'data', 'null'::jsonb), now_at
  from jsonb_array_elements(changes) with ordinality as c (item, n)
  order by c.n
  on conflict (restaurant_id, kind, id) do update set data = excluded.data, version = excluded.version;
  update public.restaurants set revision = now_at, next_order_number = number_to where id = here;
  insert into public.saves (restaurant_id, id) values (here, save_id);
  delete from public.saves s where s.restaurant_id = here and s.saved_at < now() - interval '2 days';
  insert into public.pulses as p (restaurant_id, revision) values (here, now_at)
  on conflict (restaurant_id) do update set revision = excluded.revision;
  return now_at;
end $$;

/* As in 0005, with the GST rate. */
create or replace function public.public_menu(code text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'name', r.name,
    'open', r.ordering_open,
    'gst', r.gst,
    'menu', (
      select coalesce(jsonb_agg(c.data order by c.position), '[]'::jsonb)
      from public.records c
      where c.restaurant_id = r.id and c.kind = 'menu' and c.data is not null
    )
  )
  from public.restaurants r where r.order_code = code
$$;

/* As in 0005, and the order keeps the GST rate. */
create or replace function public.place_order(
  code text, order_id uuid, customer text, phone text, items jsonb, expected_subtotal bigint
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  here public.restaurants;
  who text := regexp_replace(btrim(coalesce(customer, '')), '\s+', ' ', 'g');
  tel text := regexp_replace(btrim(coalesce(phone, '')), '\s+', ' ', 'g');
  digits text := regexp_replace(coalesce(phone, ''), '\D', '', 'g');
  waiting integer;
  waiting_here integer;
  line jsonb;
  dish jsonb;
  amount integer;
  lines jsonb := '[]'::jsonb;
  subtotal bigint := 0;
begin
  select * into here from public.restaurants r where r.order_code = code for update;
  if here.id is null or order_id is null then
    raise exception 'This ordering page no longer exists.';
  end if;
  if exists (
    select 1 from public.records r
    where r.restaurant_id = here.id and r.kind = 'order' and r.id = order_id::text
  ) then
    return;
  end if;
  if not here.ordering_open then
    raise exception 'The restaurant is not taking online orders right now.';
  end if;
  if char_length(who) not between 1 and 40 then
    raise exception 'Enter your name, up to 40 characters.';
  end if;
  if tel !~ '^\+?[0-9 ()-]+$' or char_length(tel) > 24 or char_length(digits) not between 7 and 15 then
    raise exception 'Check your phone number. The restaurant may need to call you.';
  end if;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 30 then
    raise exception 'Choose between 1 and 30 different dishes.';
  end if;

  -- Keeps one person, or a prank, from burying the restaurant in orders.
  select count(*), count(*) filter (where regexp_replace(r.data ->> 'phone', '\D', '', 'g') = digits)
  into waiting, waiting_here
  from public.records r
  where r.restaurant_id = here.id and r.kind = 'order' and r.data -> 'acceptance' ->> 'state' = 'pending';
  if waiting_here >= 3 then
    raise exception 'You already have 3 orders waiting for an answer.';
  end if;
  if waiting >= 20 then
    raise exception 'The restaurant has many orders to answer. Try again in a few minutes.';
  end if;

  for line in select * from jsonb_array_elements(items) loop
    if coalesce(line ->> 'quantity', '') !~ '^[0-9]{1,2}$' or (line ->> 'quantity')::integer not between 1 and 20 then
      raise exception 'Choose between 1 and 20 of each dish.';
    end if;
    amount := (line ->> 'quantity')::integer;
    select r.data into dish from public.records r
    where r.restaurant_id = here.id and r.kind = 'menu' and r.id = line ->> 'menuItemId' and r.data is not null;
    if dish is null then
      raise exception 'A dish has just left the menu. Check your order and try again.';
    end if;
    if (dish ->> 'soldOut')::boolean then
      raise exception '% has just sold out. Check your order and try again.', dish ->> 'name';
    end if;
    subtotal := subtotal + (dish ->> 'price')::bigint * amount;
    lines := lines || jsonb_build_object(
      'id', gen_random_uuid(), 'menuItemId', dish ->> 'id', 'name', dish ->> 'name',
      'unitPrice', dish -> 'price', 'quantity', amount,
      'note', left(btrim(coalesce(line ->> 'note', '')), 80), 'status', 'draft', 'roundId', null
    );
  end loop;
  if subtotal is distinct from expected_subtotal then
    raise exception 'A price has just changed. Check the new total and try again.';
  end if;

  insert into public.records (restaurant_id, kind, id, version, data)
  values (here.id, 'order', order_id::text, here.revision + 1, jsonb_build_object(
    'id', order_id, 'number', here.next_order_number, 'type', 'online',
    'customer', who, 'phone', tel, 'fulfilment', 'pickup',
    'acceptance', jsonb_build_object('state', 'pending'),
    'items', lines, 'rounds', '[]'::jsonb, 'discount', null, 'tip', 0, 'gst', here.gst, 'payments', '[]'::jsonb,
    'createdAt', floor(extract(epoch from now()) * 1000)::bigint, 'billRequestedAt', null, 'closed', null
  ));
  update public.restaurants
  set revision = here.revision + 1, next_order_number = here.next_order_number + 1 where id = here.id;
  insert into public.pulses as p (restaurant_id, revision) values (here.id, here.revision + 1)
  on conflict (restaurant_id) do update set revision = excluded.revision;
end $$;

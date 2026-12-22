-- A public page where customers see the menu, order for pickup and follow their order.
-- These are the only functions a person can use without signing in. They never trust a
-- price, name or status from the customer: the order is written here, from the menu.

alter table public.restaurants
  -- In the public link. Separate from the staff joining code, which must stay private.
  add column order_code text not null unique default substr(md5(gen_random_uuid()::text), 1, 10),
  add column ordering_open boolean not null default false;

create index records_pending on public.records (restaurant_id)
  where kind = 'order' and data -> 'acceptance' ->> 'state' = 'pending';

create or replace function public.my_membership() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'userId', m.user_id,
    'name', m.name,
    'role', m.role,
    'restaurantName', r.name,
    'joinCode', case when m.role = 'manager' then r.join_code end,
    'orderCode', case when m.role = 'manager' then r.order_code end,
    'orderingOpen', case when m.role = 'manager' then r.ordering_open end
  )
  from public.members m
  join public.restaurants r on r.id = m.restaurant_id
  where m.user_id = (select auth.uid())
$$;

create function public.set_online_ordering(is_open boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.managed_restaurant();
begin
  update public.restaurants set ordering_open = coalesce(is_open, false) where id = here;
end $$;

/* Null if no restaurant has this link. */
create function public.public_menu(code text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'name', r.name,
    'open', r.ordering_open,
    'menu', (
      select coalesce(jsonb_agg(c.data order by c.position), '[]'::jsonb)
      from public.records c
      where c.restaurant_id = r.id and c.kind = 'menu' and c.data is not null
    )
  )
  from public.restaurants r where r.order_code = code
$$;

/* items: [{menuItemId, quantity, note}]. The order's id is made on the customer's device. It
   is what lets them follow the order, and sending the same id again orders nothing twice. */
create function public.place_order(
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
    'items', lines, 'rounds', '[]'::jsonb, 'discount', null, 'tip', 0, 'payments', '[]'::jsonb,
    'createdAt', floor(extract(epoch from now()) * 1000)::bigint, 'billRequestedAt', null, 'closed', null
  ));
  update public.restaurants
  set revision = here.revision + 1, next_order_number = here.next_order_number + 1 where id = here.id;
  insert into public.pulses as p (restaurant_id, revision) values (here.id, here.revision + 1)
  on conflict (restaurant_id) do update set revision = excluded.revision;
end $$;

/* Only for someone who holds the order's own id, which cannot be guessed. */
create function public.track_order(code text, order_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('name', r.name, 'order', o.data)
  from public.restaurants r
  join public.records o on o.restaurant_id = r.id and o.kind = 'order' and o.id = order_id::text
  where r.order_code = code and o.data ->> 'type' = 'online'
$$;

revoke execute on function
  public.set_online_ordering(boolean), public.public_menu(text),
  public.place_order(text, uuid, text, text, jsonb, bigint), public.track_order(text, uuid)
from public, anon, authenticated;
grant execute on function public.set_online_ordering(boolean) to authenticated;
grant execute on function
  public.public_menu(text), public.place_order(text, uuid, text, text, jsonb, bigint), public.track_order(text, uuid)
to anon, authenticated;

/* As in 0004, and cashiers may also answer and hand over online orders. */
create or replace function private.may_change(who public.staff_role, what public.record_kind, before jsonb, after jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  was text := coalesce(before ->> 'type', after ->> 'type');
  becomes text := coalesce(after ->> 'type', before ->> 'type');
begin
  if who = 'cashier' and what = 'order' and was = becomes and was in ('takeaway', 'online') then
    -- Payments and paid orders stay protected, exactly as they are for a manager.
    return private.may_change_by_role('manager', what, before, after);
  end if;
  return private.may_change_by_role(who, what, before, after);
end $$;

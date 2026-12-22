-- The menu, tables and orders of each restaurant, shared live between devices.
--
-- Each dish, table and order is one row holding the same JSON the app works with.
-- Every save raises the restaurant's revision and stamps it on the rows it wrote, so:
--   * a device asks for "everything after revision 41" to catch up
--   * a save names the version it was based on, and is refused if that is out of date

alter table public.restaurants
  add column revision bigint not null default 0,
  add column next_order_number integer not null default 1;

create type public.record_kind as enum ('menu', 'table', 'order');

create table public.records (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  kind public.record_kind not null,
  id text not null check (char_length(id) between 1 and 80),
  -- Null marks something removed, so other devices learn that it is gone.
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000)),
  version bigint not null,
  -- Keeps the menu and tables in the order they were added.
  position bigint generated always as identity,
  primary key (restaurant_id, kind, id)
);
create index records_changes on public.records (restaurant_id, version);

-- Saves already done. If an answer is lost on the way back, the device sends the
-- same save again, and it must not take the same payment twice.
create table public.saves (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  id uuid not null,
  saved_at timestamptz not null default now(),
  primary key (restaurant_id, id)
);

-- One small row per restaurant that devices listen to. It says only that something changed.
create table public.pulses (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  revision bigint not null
);

alter table public.records enable row level security;
alter table public.saves enable row level security;
alter table public.pulses enable row level security;
revoke all on public.records, public.saves, public.pulses from public, anon, authenticated;

create function private.my_restaurant() returns uuid
language sql stable security definer set search_path = ''
as $$ select restaurant_id from public.members where user_id = (select auth.uid()) and role is not null $$;
revoke execute on function private.my_restaurant() from public;
grant usage on schema private to authenticated;
grant execute on function private.my_restaurant() to authenticated;

grant select on public.pulses to authenticated;
create policy "Staff hear about their own restaurant" on public.pulses
  for select to authenticated using (restaurant_id = (select private.my_restaurant()));
alter publication supabase_realtime add table public.pulses;

/* Whether a role may make this change. The app follows the finer rules, such as
   which status comes next. This stops anyone from doing another role's job. */
create function private.may_change(who public.staff_role, what public.record_kind, before jsonb, after jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  bill text[] := array['payments', 'discount', 'tip', 'split', 'closed'];
  paid integer := coalesce(jsonb_array_length(before -> 'payments'), 0);
begin
  if what = 'menu' then
    return who = 'manager'
      or (who = 'kitchen' and before - 'soldOut' = after - 'soldOut');
  end if;

  if what = 'table' then
    return who = 'manager'
      or (who = 'waiter' and before - array['orderId', 'reservation'] = after - array['orderId', 'reservation'])
      -- Taking the last payment frees the table.
      or (who = 'cashier' and before - 'orderId' = after - 'orderId' and after -> 'orderId' = 'null'::jsonb);
  end if;

  -- For everyone, managers too: money taken stays on record, and a paid order is final.
  if before -> 'closed' ->> 'reason' = 'paid' then
    return false;
  end if;
  if paid > 0 then
    if after is null then
      return false;
    end if;
    for i in 0 .. paid - 1 loop
      if after -> 'payments' -> i is distinct from before -> 'payments' -> i then
        return false;
      end if;
    end loop;
  end if;

  if who = 'manager' then
    return true;
  end if;
  if who = 'waiter' then
    return coalesce(after -> 'payments', '[]'::jsonb) = coalesce(before -> 'payments', '[]'::jsonb)
      and coalesce(after -> 'discount', 'null'::jsonb) = coalesce(before -> 'discount', 'null'::jsonb)
      -- Serving the last dish of an order paid in advance closes it.
      and (coalesce(after -> 'closed' ->> 'reason', '') <> 'paid' or paid > 0);
  end if;
  if before is null or after is null then
    return false;
  end if;
  if who = 'cashier' then
    return before - bill = after - bill;
  end if;
  -- Kitchen: only the status of dishes, and never to served or cancelled.
  return before - 'items' = after - 'items'
    and jsonb_array_length(before -> 'items') = jsonb_array_length(after -> 'items')
    and not exists (
      select 1
      from jsonb_array_elements(before -> 'items') with ordinality as b (item, n)
      join jsonb_array_elements(after -> 'items') with ordinality as a (item, n) using (n)
      where b.item <> a.item
        and (b.item - 'status' <> a.item - 'status'
          or b.item ->> 'status' not in ('new', 'cooking', 'ready')
          or a.item ->> 'status' not in ('new', 'cooking', 'ready'))
    );
end $$;

/* Everything saved after a revision. Starting from 0 leaves out orders closed over a day ago. */
create function public.load_changes(since bigint) returns jsonb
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

/* Saves one action, all or nothing. Returns the new revision, or null if any of it was
   based on an old version. The device then catches up and tries the action again.
   changes: [{kind, id, version, data}], where version 0 means new and data null means removed. */
create function public.save_changes(save_id uuid, changes jsonb, number_from integer, number_to integer)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.my_restaurant();
  who public.staff_role;
  now_at bigint;
  next_number integer;
  change record;
  old public.records;
begin
  -- One save at a time per restaurant.
  select revision, next_order_number into now_at, next_number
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
    if who not in ('waiter', 'manager') or number_to <> number_from + 1 then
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

revoke execute on function private.may_change(public.staff_role, public.record_kind, jsonb, jsonb) from public;
revoke execute on function
  public.load_changes(bigint), public.save_changes(uuid, jsonb, integer, integer)
from public, anon;
grant execute on function
  public.load_changes(bigint), public.save_changes(uuid, jsonb, integer, integer)
to authenticated;

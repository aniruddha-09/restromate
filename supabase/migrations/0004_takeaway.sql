-- Takeaway orders are often taken at the till, so cashiers may take them too.
-- Dine-in food stays out of a cashier's reach.

alter function private.may_change(public.staff_role, public.record_kind, jsonb, jsonb) rename to may_change_by_role;

create function private.may_change(who public.staff_role, what public.record_kind, before jsonb, after jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if who = 'cashier' and what = 'order'
    and coalesce(before ->> 'type', 'takeaway') = 'takeaway'
    and coalesce(after ->> 'type', 'takeaway') = 'takeaway'
  then
    -- Payments and paid orders stay protected, exactly as they are for a manager.
    return private.may_change_by_role('manager', what, before, after);
  end if;
  return private.may_change_by_role(who, what, before, after);
end $$;
revoke execute on function private.may_change(public.staff_role, public.record_kind, jsonb, jsonb) from public;

/* As in 0002, except that cashiers may use the next order number too. */
create or replace function public.save_changes(save_id uuid, changes jsonb, number_from integer, number_to integer)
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

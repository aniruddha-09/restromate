-- Accounts, roles and staff approval.
-- The browser can only call the functions at the end of this file. It cannot
-- read or change the tables directly, so every rule is enforced here.

create type public.staff_role as enum ('manager', 'waiter', 'kitchen', 'cashier');

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  join_code text not null unique,
  created_at timestamptz not null default now()
);

create table public.members (
  -- One person works at one restaurant.
  user_id uuid primary key references auth.users (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  -- Null until a manager approves this person.
  role public.staff_role,
  created_at timestamptz not null default now()
);
create index members_restaurant_id on public.members (restaurant_id);

alter table public.restaurants enable row level security;
alter table public.members enable row level security;
revoke all on public.restaurants, public.members from public, anon, authenticated;

-- Helpers. They live outside the public schema, so the browser cannot call them.
create schema private;
revoke all on schema private from public;

create function private.new_join_code() returns text
language sql volatile set search_path = ''
as $$ select upper(substr(md5(gen_random_uuid()::text), 1, 8)) $$;

/* The caller's restaurant, or an error if the caller is not an approved manager.
   Locks the restaurant, so two managers cannot remove each other at once. */
create function private.managed_restaurant() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  found_id uuid;
begin
  select restaurant_id into found_id from public.members where user_id = (select auth.uid());
  perform 1 from public.restaurants where id = found_id for update;
  -- Checked after the lock: the role may have changed while waiting for it.
  if not exists (
    select 1 from public.members
    where user_id = (select auth.uid()) and restaurant_id = found_id and role = 'manager'
  ) then
    raise exception 'Only a manager can do this.';
  end if;
  return found_id;
end $$;

create function private.require_new_member() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if exists (select 1 from public.members where user_id = me) then
    raise exception 'You already belong to a restaurant.';
  end if;
  return me;
end $$;

create function private.clean_name(value text, what text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  cleaned text := btrim(coalesce(value, ''));
begin
  if char_length(cleaned) not between 1 and 60 then
    raise exception '% must be 1 to 60 characters.', what;
  end if;
  return cleaned;
end $$;

-- Functions the browser can call.

create function public.my_membership() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'userId', m.user_id,
    'name', m.name,
    'role', m.role,
    'restaurantName', r.name,
    'joinCode', case when m.role = 'manager' then r.join_code end
  )
  from public.members m
  join public.restaurants r on r.id = m.restaurant_id
  where m.user_id = (select auth.uid())
$$;

create function public.create_restaurant(restaurant_name text, person_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.require_new_member();
  new_id uuid;
begin
  insert into public.restaurants (name, join_code)
  values (private.clean_name(restaurant_name, 'The restaurant name'), private.new_join_code())
  returning id into new_id;
  insert into public.members (user_id, restaurant_id, name, role)
  values (me, new_id, private.clean_name(person_name, 'Your name'), 'manager');
end $$;

create function public.join_restaurant(code text, person_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.require_new_member();
  found_id uuid;
begin
  select id into found_id from public.restaurants
  where join_code = upper(regexp_replace(coalesce(code, ''), '\s', '', 'g'));
  if found_id is null then
    raise exception 'No restaurant has that code. Check it with your manager.';
  end if;
  insert into public.members (user_id, restaurant_id, name)
  values (me, found_id, private.clean_name(person_name, 'Your name'));
end $$;

-- Withdraws a request that has not been approved yet.
create function public.cancel_request() returns void
language sql security definer set search_path = ''
as $$ delete from public.members where user_id = (select auth.uid()) and role is null $$;

create function public.list_staff() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.managed_restaurant();
begin
  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object('userId', m.user_id, 'name', m.name, 'email', u.email, 'role', m.role)
        order by m.created_at, m.user_id
      ),
      '[]'::jsonb
    )
    from public.members m
    join auth.users u on u.id = m.user_id
    where m.restaurant_id = here
  );
end $$;

create function private.keep_a_manager(here uuid, leaving uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.members where restaurant_id = here and role = 'manager' and user_id <> leaving
  ) then
    raise exception 'A restaurant needs at least one manager.';
  end if;
end $$;

-- Approves a new person, or changes the role of someone already working here.
create function public.set_staff_role(member_id uuid, new_role public.staff_role) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.managed_restaurant();
begin
  if new_role is null then
    raise exception 'Choose a role.';
  end if;
  if new_role <> 'manager' then
    perform private.keep_a_manager(here, member_id);
  end if;
  update public.members set role = new_role where user_id = member_id and restaurant_id = here;
  if not found then
    raise exception 'This person is no longer on your staff list.';
  end if;
end $$;

create function public.remove_staff(member_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.managed_restaurant();
begin
  perform private.keep_a_manager(here, member_id);
  delete from public.members where user_id = member_id and restaurant_id = here;
end $$;

-- Makes the old code useless, for when it has been shared too widely.
create function public.replace_join_code() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.managed_restaurant();
begin
  update public.restaurants set join_code = private.new_join_code() where id = here;
end $$;

-- Postgres lets everyone run new functions by default. Allow signed-in people only.
revoke execute on all functions in schema private from public;
revoke execute on function
  public.my_membership(), public.create_restaurant(text, text), public.join_restaurant(text, text),
  public.cancel_request(), public.list_staff(), public.set_staff_role(uuid, public.staff_role),
  public.remove_staff(uuid), public.replace_join_code()
from public, anon;
grant execute on function
  public.my_membership(), public.create_restaurant(text, text), public.join_restaurant(text, text),
  public.cancel_request(), public.list_staff(), public.set_staff_role(uuid, public.staff_role),
  public.remove_staff(uuid), public.replace_join_code()
to authenticated;

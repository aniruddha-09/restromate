-- What managers need to set up their restaurant.

create function public.rename_restaurant(new_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  here uuid := private.managed_restaurant();
begin
  update public.restaurants set name = private.clean_name(new_name, 'The restaurant name') where id = here;
end $$;
revoke execute on function public.rename_restaurant(text) from public, anon;
grant execute on function public.rename_restaurant(text) to authenticated;

/* Two managers can add or move different tables at the same moment. Neither save is out of
   date, but together they could share a number or a place, and one table would hide another. */
create function private.check_floor() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.records r
    where r.restaurant_id = new.restaurant_id and r.kind = 'table' and r.id <> new.id and r.data is not null
      and (
        r.data -> 'number' = new.data -> 'number'
        or (
          r.data -> 'position' -> 'y' = new.data -> 'position' -> 'y'
          and int4range((r.data -> 'position' ->> 'x')::int, (r.data -> 'position' ->> 'x')::int + case r.data ->> 'shape' when 'long' then 2 else 1 end)
            && int4range((new.data -> 'position' ->> 'x')::int, (new.data -> 'position' ->> 'x')::int + case new.data ->> 'shape' when 'long' then 2 else 1 end)
        )
      )
  ) then
    raise exception 'Someone else changed the tables at the same moment. Try again.';
  end if;
  return null;
end $$;
revoke execute on function private.check_floor() from public;

-- After the whole save, so tables can swap places.
create trigger check_floor after insert or update on public.records
  for each row when (new.kind = 'table' and new.data is not null)
  execute function private.check_floor();

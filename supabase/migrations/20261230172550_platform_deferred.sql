-- Manual confirmation of a platform's own queue. No delivery job is created.
alter table public.publications
  add column platform_deferred boolean not null default false,
  add constraint deferred_requires_schedule check (
    not platform_deferred or (status = 'scheduled' and scheduled_on is not null)
  );

grant insert (platform_deferred), update (platform_deferred) on public.publications to authenticated;

-- This also covers drag/drop, batch scheduling, reserve and archive RPCs.
create function public.clear_platform_deferred()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status <> 'scheduled' or (old.platform_deferred and
    (old.scheduled_on, old.scheduled_time, old.schedule_slot, old.publication_method)
    is distinct from (new.scheduled_on, new.scheduled_time, new.schedule_slot, new.publication_method))
  then
    new.platform_deferred := false;
  end if;
  return new;
end;
$$;

create trigger clear_platform_deferred_before_move
  before update on public.publications
  for each row execute function public.clear_platform_deferred();

revoke all on function public.clear_platform_deferred() from public, anon, authenticated;

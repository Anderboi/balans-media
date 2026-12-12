alter table public.publications
  add column is_pinned boolean not null default false,
  add constraint publications_pin_requires_schedule check (not is_pinned or status = 'scheduled');

grant update (is_pinned) on public.publications to authenticated;

create function public.clear_publication_pin_on_status_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.status = 'scheduled' and new.status <> 'scheduled' then
    new.is_pinned := false;
  end if;
  return new;
end;
$$;

create trigger clear_publication_pin_on_status_change
  before update of status on public.publications
  for each row execute function public.clear_publication_pin_on_status_change();

revoke all on function public.clear_publication_pin_on_status_change() from public, anon, authenticated;

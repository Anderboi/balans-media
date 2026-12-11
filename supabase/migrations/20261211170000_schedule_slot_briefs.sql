-- The detailed brief belongs to the same snapshot as the other slot fields.
create function public.schedule_template_version_is_valid(template jsonb)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when octet_length(template::text) <= 768000 and public.schedule_template_is_valid(template) then
      not exists (
        select 1 from jsonb_array_elements(template) as slot(value)
        where value ? 'brief' and (
          jsonb_typeof(value -> 'brief') is distinct from 'string'
          or char_length(value ->> 'brief') > 4000
        )
      )
    else false
  end;
$$;

revoke all on function public.schedule_template_version_is_valid(jsonb) from public, anon, authenticated;
grant execute on function public.schedule_template_version_is_valid(jsonb) to authenticated;

alter table public.schedule_template_versions
  drop constraint schedule_template_versions_slots_check,
  add constraint schedule_template_versions_slots_check
    check (public.schedule_template_version_is_valid(slots));

create or replace function public.save_schedule_template_version(
  starts_on date, expected_revision integer, template_slots jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws public.workspaces%rowtype;
  current_version record;
  next_revision integer;
begin
  select * into ws from public.workspaces where owner_id = (select auth.uid()) for update;
  if not found then raise exception using errcode = 'PT403', message = 'access_denied'; end if;
  if starts_on is null or starts_on > date '9999-12-31' or extract(isodow from starts_on) <> 1
    or starts_on <= (now() at time zone ws.time_zone)::date then
    raise exception using errcode = 'PT422', message = 'future_week_required';
  end if;
  if expected_revision is null or expected_revision < 0
    or not public.schedule_template_version_is_valid(template_slots) then
    raise exception using errcode = 'PT422', message = 'invalid_template';
  end if;
  if exists (
    select 1 from jsonb_array_elements(template_slots) as slot(value)
    cross join lateral jsonb_array_elements_text(slot.value -> 'platforms') as target(key)
    where not exists (select 1 from public.platforms where key = target.key)
  ) then
    raise exception using errcode = 'PT422', message = 'invalid_template';
  end if;

  select * into current_version from public.read_schedule_template_version(ws.id, starts_on);
  if current_version.effective_from = starts_on and current_version.slots = template_slots then
    return current_version.revision;
  end if;
  if expected_revision is distinct from current_version.revision then
    raise exception using errcode = 'PT412', message = 'template_changed';
  end if;

  -- A workspace created after the migration gets its baseline on first save.
  insert into public.schedule_template_versions (workspace_id, effective_from, revision, slots)
  values (ws.id, date '0001-01-01', ws.schedule_revision,
    case when public.schedule_template_is_valid(ws.schedule_template) then ws.schedule_template
         else public.default_schedule_template() end)
  on conflict (workspace_id, effective_from) do nothing;

  select max(revision) into next_revision from public.schedule_template_versions where workspace_id = ws.id;
  if next_revision >= 2147483646 then raise exception 'template_revision_limit'; end if;
  next_revision := next_revision + 1;
  insert into public.schedule_template_versions (workspace_id, effective_from, revision, slots)
  values (ws.id, starts_on, next_revision, template_slots)
  on conflict (workspace_id, effective_from) do update
    set revision = excluded.revision, slots = excluded.slots;
  return next_revision;
end;
$$;

revoke all on function public.save_schedule_template_version(date, integer, jsonb) from public, anon, authenticated;
grant execute on function public.save_schedule_template_version(date, integer, jsonb) to authenticated;

-- Apply exactly the assignments shown in the preview, in one transaction.
create function public.apply_schedule_autofill(week_start date, template_revision integer, assignments jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  today date;
  current_revision integer;
  expected_count integer;
  found_count integer;
  ready_count integer;
  reserve_count integer;
  replay_count integer;
  batch record;
  applied jsonb := '[]'::jsonb;
begin
  if week_start is null or week_start not between date '0001-01-01' and date '9999-12-25'
    or extract(isodow from week_start) <> 1 or template_revision is null
    or template_revision not between 0 and 2147483646
    or jsonb_typeof(assignments) is distinct from 'array' then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;
  expected_count := jsonb_array_length(assignments);
  if expected_count not between 1 and 800 or exists (
    select from jsonb_to_recordset(assignments) as a(id uuid, revision integer, date date, slot text)
    where a.id is null or a.revision is null or a.revision not between 0 and 2147483646
      or a.date is null or a.date not between week_start and week_start + 6
      or a.slot is null or a.slot !~ '^[a-z0-9-]{1,64}$'
  ) or expected_count <> (
    select count(distinct id) from jsonb_to_recordset(assignments) as a(id uuid)
  ) then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;

  select w.id, (now() at time zone w.time_zone)::date into workspace, today
    from public.workspaces as w where owner_id = (select auth.uid()) for update;
  if not found then raise exception using errcode = 'PT403', message = 'access_denied'; end if;
  select v.revision into current_revision from public.read_schedule_template_version(workspace, week_start) as v;
  if current_revision is distinct from template_revision then
    raise exception using errcode = 'PT412', message = 'template_changed';
  end if;

  perform i.id from public.content_items as i
    where i.workspace_id = workspace and exists (
      select from public.publications as p
      join jsonb_to_recordset(assignments) as a(id uuid) on p.id = a.id
      where p.workspace_id = workspace and p.item_id = i.id
    ) order by i.id for share of i;
  perform p.id from public.publications as p
    join jsonb_to_recordset(assignments) as a(id uuid) on p.id = a.id
    where p.workspace_id = workspace order by p.id for update of p;

  select count(*), count(*) filter (where i.status = 'ready'),
    count(*) filter (where p.status = 'reserve' and p.revision = a.revision),
    count(*) filter (where p.status = 'scheduled' and p.revision = a.revision + 1
      and p.scheduled_on = a.date and p.schedule_slot = a.slot)
    into found_count, ready_count, reserve_count, replay_count
    from jsonb_to_recordset(assignments) as a(id uuid, revision integer, date date, slot text)
    join public.publications as p on p.workspace_id = workspace and p.id = a.id
    join public.content_items as i on i.workspace_id = workspace and i.id = p.item_id;

  if found_count = expected_count and replay_count = expected_count then
    return (select jsonb_agg(to_jsonb(p)) from public.publications as p
      join jsonb_to_recordset(assignments) as a(id uuid) on p.id = a.id
      where p.workspace_id = workspace);
  end if;
  if found_count <> expected_count or ready_count <> expected_count or reserve_count <> expected_count then
    raise exception using errcode = 'PT412', message = 'release_changed';
  end if;
  if exists (select from jsonb_to_recordset(assignments) as a(date date) where a.date < today) then
    raise exception using errcode = 'PT422', message = 'past_date';
  end if;

  for batch in
    select a.date, a.slot, jsonb_agg(jsonb_build_object('id', a.id, 'revision', a.revision) order by a.id) as releases
    from jsonb_to_recordset(assignments) as a(id uuid, revision integer, date date, slot text)
    join public.publications as p on p.workspace_id = workspace and p.id = a.id
    group by a.date, a.slot, p.item_id order by a.date, a.slot, p.item_id
  loop
    applied := applied || public.move_publication_group(jsonb_build_object(
      'templateRevision', template_revision,
      'target', jsonb_build_object('date', batch.date, 'slot', batch.slot),
      'publications', batch.releases
    ));
  end loop;
  return applied;
end;
$$;

revoke all on function public.apply_schedule_autofill(date, integer, jsonb) from public, anon, authenticated;
grant execute on function public.apply_schedule_autofill(date, integer, jsonb) to authenticated;

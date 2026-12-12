create or replace function public.apply_schedule_range(week_start date, template_revisions integer[], assignments jsonb, missed boolean, daily_limit integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  workspace uuid;
  today date;
  current_revision integer;
  last_day date;
  idx integer;
  expected_count integer;
  found_count integer;
  ready_count integer;
  eligible_count integer;
  replay_count integer;
  batch record;
  origins jsonb;
  applied jsonb := '[]'::jsonb;
begin
  if week_start is null or week_start not between date '0001-01-01' and date '9999-12-25'
    or extract(isodow from week_start) <> 1 or missed is null or daily_limit is null or daily_limit not between 0 and 10
    or template_revisions is null or array_ndims(template_revisions) is distinct from 1
    or array_lower(template_revisions,1) <> 1 or cardinality(template_revisions) not in (1,2,4)
    or jsonb_typeof(assignments) is distinct from 'array' then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;
  last_day := week_start + cardinality(template_revisions) * 7 - 1;
  expected_count := jsonb_array_length(assignments);
  if expected_count not between 1 and 800 or exists (
    select from jsonb_to_recordset(assignments) as a(id uuid, revision integer, date date, slot text)
    where a.id is null or a.revision is null or a.revision not between 0 and 2147483646
      or a.date is null or a.date not between week_start and last_day
      or a.slot is null or a.slot !~ '^[a-z0-9-]{1,64}$'
  ) or expected_count <> (
    select count(distinct id) from jsonb_to_recordset(assignments) as a(id uuid)
  ) then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;

  select w.id, (now() at time zone w.time_zone)::date into workspace, today
    from public.workspaces as w where owner_id = (select auth.uid()) for update;
  if not found then raise exception using errcode = 'PT403', message = 'access_denied'; end if;
  for idx in 1..cardinality(template_revisions) loop
    select v.revision into current_revision from public.read_schedule_template_version(workspace, week_start + (idx-1)*7) v;
    if template_revisions[idx] is null or current_revision is distinct from template_revisions[idx] then
      raise exception using errcode = 'PT412', message = 'template_changed';
    end if;
  end loop;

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
    count(*) filter (where p.revision = a.revision and not p.is_pinned and (
      (not missed and p.status = 'reserve' and a.from_date is null and a.from_slot is null)
      or (p.status = 'scheduled' and p.scheduled_on = a.from_date and p.schedule_slot = a.from_slot
        and p.scheduled_time is not null and (
          (not missed and p.scheduled_on between greatest(today, week_start) and last_day)
          or (missed and p.scheduled_on < today))
        and (p.scheduled_on, p.schedule_slot) <> (a.date, a.slot)))),
    count(*) filter (where p.status = 'scheduled' and p.revision = a.revision + 1
      and p.scheduled_on = a.date and p.schedule_slot = a.slot)
    into found_count, ready_count, eligible_count, replay_count
    from jsonb_to_recordset(assignments) as a(id uuid, revision integer, date date, slot text, from_date date, from_slot text)
    join public.publications as p on p.workspace_id = workspace and p.id = a.id
    join public.content_items as i on i.workspace_id = workspace and i.id = p.item_id;

  if found_count = expected_count and replay_count = expected_count then
    return (select jsonb_agg(to_jsonb(p)) from public.publications as p
      join jsonb_to_recordset(assignments) as a(id uuid) on p.id = a.id
      where p.workspace_id = workspace);
  end if;
  if found_count <> expected_count or ready_count <> expected_count or eligible_count <> expected_count then
    raise exception using errcode = 'PT412', message = 'release_changed';
  end if;
  if exists (select from jsonb_to_recordset(assignments) as a(date date) where a.date < today) then
    raise exception using errcode = 'PT422', message = 'past_date';
  end if;

  -- Check positive net changes only. A swap can preserve an existing
  -- over-limit day. Include scheduled, published and off-template entries.
  if daily_limit > 0 and exists (
    with changes as (
      select a.date as day, p.platform_key, 1 as delta
      from jsonb_to_recordset(assignments) a(id uuid, date date)
      join public.publications p on p.id = a.id and p.workspace_id = workspace
      union all
      select p.scheduled_on, p.platform_key, -1
      from jsonb_to_recordset(assignments) a(id uuid)
      join public.publications p on p.id = a.id and p.workspace_id = workspace and p.status = 'scheduled'
    ), increases as (
      select day, platform_key, sum(delta) as extra from changes
      group by day, platform_key having sum(delta) > 0
    )
    select from increases i where i.extra + (
      select count(*) from public.publications p where p.workspace_id = workspace
        and p.platform_key = i.platform_key and p.status in ('scheduled','published')
        and coalesce(p.scheduled_on,p.published_on) = i.day
    ) > daily_limit
  ) then
    raise exception using errcode = 'PT412', message = 'daily_limit';
  end if;

  -- Vacate all moving sources together so cycles can pass the unique position
  -- constraint. Only the final group writes increment revisions. All rows are locked.
  select jsonb_object_agg(p.id, jsonb_build_object('date', p.scheduled_on, 'slot', p.schedule_slot,
    'time', p.scheduled_time, 'template', (select v.revision from public.read_schedule_template_version(workspace, p.scheduled_on) v))) into origins
    from public.publications p join jsonb_to_recordset(assignments) a(id uuid) on p.id = a.id
    where p.workspace_id = workspace and p.status = 'scheduled';
  if origins is not null then
    update public.publications p set status = 'reserve', scheduled_on = null, scheduled_time = null, schedule_slot = null
      where p.workspace_id = workspace and origins ? p.id::text;
  end if;

  for batch in
    select a.date, a.slot, jsonb_agg(jsonb_build_object('id', a.id, 'revision', a.revision) order by a.id) as releases
    from jsonb_to_recordset(assignments) as a(id uuid, revision integer, date date, slot text)
    join public.publications as p on p.workspace_id = workspace and p.id = a.id
    group by a.date, a.slot, p.item_id order by a.date, a.slot, p.item_id
  loop
    applied := applied || public.move_publication_group(jsonb_build_object(
      'templateRevision', template_revisions[1 + (batch.date - week_start) / 7],
      'target', jsonb_build_object('date', batch.date, 'slot', batch.slot),
      'publications', batch.releases
    ));
  end loop;
  insert into public.schedule_autofill_history(workspace_id, week_start, releases)
    select workspace, apply_schedule_range.week_start, jsonb_agg(jsonb_build_object(
      'origin', origins -> p.id::text, 'id', p.id, 'revision', p.revision, 'title', i.title,
      'platform', p.platform_key, 'method', p.publication_method,
      'date', p.scheduled_on, 'slot', p.schedule_slot, 'time', p.scheduled_time
    ) order by p.scheduled_on, p.scheduled_time, p.platform_key, p.id)
    from public.publications p
    join jsonb_to_recordset(assignments) a(id uuid) on a.id = p.id
    join public.content_items i on i.workspace_id = workspace and i.id = p.item_id
    where p.workspace_id = workspace;
  return applied;
end;
$$;

revoke all on function public.apply_schedule_range(date, integer[], jsonb, boolean, integer) from public, anon, authenticated;
grant execute on function public.apply_schedule_range(date, integer[], jsonb, boolean, integer) to authenticated;

create or replace function public.undo_schedule_autofill(target_week date, batch_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  workspace uuid;
  latest public.schedule_autofill_history%rowtype;
  conflict record;
  restored jsonb;
begin
  select w.id into workspace from public.workspaces w
    where w.owner_id = (select auth.uid()) for update;
  if not found then raise exception using errcode = 'PT403', message = 'access_denied'; end if;
  select h.* into latest from public.schedule_autofill_history h
    where h.workspace_id = workspace and h.week_start = target_week order by h.seq desc limit 1;
  if not found or latest.id is distinct from batch_id or latest.reverses is not null then
    raise exception using errcode = 'PT412', message = 'history_changed';
  end if;

  perform p.id from public.publications p join jsonb_to_recordset(latest.releases) a(id uuid) on a.id = p.id
    where p.workspace_id = workspace order by p.id for update of p;

  select a.id, case
    when p.id is null then 'missing'
    when p.status = 'published' then 'published'
    when p.status = 'reserve' then 'reserve'
    when p.is_pinned then 'pinned'
    when p.scheduled_on is distinct from a.date or p.schedule_slot is distinct from a.slot
      or p.scheduled_time is distinct from a.time then 'moved'
    else 'changed' end as reason
  into conflict
  from jsonb_to_recordset(latest.releases) a(id uuid, revision integer, date date, slot text, "time" time, platform text, method text)
  left join public.publications p on p.workspace_id = workspace and p.id = a.id
  where p.status is distinct from 'scheduled' or p.is_pinned or p.revision is distinct from a.revision
    or p.scheduled_on is distinct from a.date or p.schedule_slot is distinct from a.slot
    or p.scheduled_time is distinct from a.time or p.platform_key is distinct from a.platform
    or p.publication_method is distinct from a.method
  order by a.date, a.time, a.platform limit 1;
  if found then
    raise exception using errcode = 'PT412', message = conflict.reason, detail = conflict.id::text;
  end if;

  -- The snapshot is server-generated. Older reserve-only batches lack origin.
  if exists (select from jsonb_to_recordset(latest.releases) a(origin jsonb) where a.origin is not null) then
    if exists (select from jsonb_to_recordset(latest.releases) a(origin jsonb)
      where a.origin is not null and (a.origin->>'template')::integer is distinct from
        (select v.revision from public.read_schedule_template_version(workspace, (a.origin->>'date')::date) v)) then
      raise exception using errcode = 'PT412', message = 'template_changed';
    end if;
    select a.id into conflict
      from jsonb_to_recordset(latest.releases) a(id uuid, platform text, origin jsonb)
      join public.publications p on p.workspace_id = workspace and p.platform_key = a.platform
        and p.scheduled_on = (a.origin->>'date')::date and p.schedule_slot = a.origin->>'slot'
        and p.status in ('scheduled','published')
      where not exists (select from jsonb_to_recordset(latest.releases) b(id uuid) where b.id = p.id)
      limit 1;
    if found then
      raise exception using errcode = 'PT412', message = 'origin_occupied', detail = conflict.id::text;
    end if;
  end if;

  with changed as (
    update public.publications p set status = 'reserve', scheduled_on = null, schedule_slot = null,
      scheduled_time = null, revision = p.revision + 1, updated_at = now()
    from jsonb_to_recordset(latest.releases) a(id uuid, revision integer)
    where p.workspace_id = workspace and p.id = a.id and p.revision = a.revision
      and p.status = 'scheduled' and not p.is_pinned
    returning p.*
  ) select jsonb_agg(to_jsonb(c)) into restored from changed c;
  if jsonb_array_length(restored) is distinct from jsonb_array_length(latest.releases) then
    raise exception using errcode = 'PT412', message = 'history_changed';
  end if;
  -- Every destination is now free, including both ends of a swap.
  update public.publications p set status = 'scheduled', scheduled_on = (a.origin->>'date')::date,
    schedule_slot = a.origin->>'slot', scheduled_time = (a.origin->>'time')::time
    from jsonb_to_recordset(latest.releases) a(id uuid, origin jsonb)
    where p.workspace_id = workspace and p.id = a.id and a.origin is not null;
  if found then
    select jsonb_agg(to_jsonb(p)) into restored from public.publications p
      join jsonb_to_recordset(latest.releases) a(id uuid) on a.id = p.id where p.workspace_id = workspace;
  end if;
  insert into public.schedule_autofill_history(workspace_id, week_start, reverses)
    values (workspace, target_week, latest.id);
  return restored;
end;
$$;
revoke all on function public.undo_schedule_autofill(date, uuid) from public, anon, authenticated;
grant execute on function public.undo_schedule_autofill(date, uuid) to authenticated;

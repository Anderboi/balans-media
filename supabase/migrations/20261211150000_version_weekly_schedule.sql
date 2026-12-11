create table public.schedule_template_versions (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  effective_from date not null check (effective_from between date '0001-01-01' and date '9999-12-31'
    and extract(isodow from effective_from) = 1),
  revision integer not null check (revision >= 0),
  slots jsonb not null check (octet_length(slots::text) <= 48000 and public.schedule_template_is_valid(slots)),
  primary key (workspace_id, effective_from),
  unique (workspace_id, revision)
);

alter table public.schedule_template_versions enable row level security;
revoke all on table public.schedule_template_versions from public, anon, authenticated;
grant select on table public.schedule_template_versions to authenticated;

create policy schedule_template_versions_read_own on public.schedule_template_versions for select to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

-- Past templates cannot be reconstructed from the former single snapshot.
-- Freeze the currently visible snapshot as the baseline for each workspace.
insert into public.schedule_template_versions (workspace_id, effective_from, revision, slots)
select id, date '0001-01-01', schedule_revision,
       case when public.schedule_template_is_valid(schedule_template) then schedule_template
            else public.default_schedule_template() end
from public.workspaces;

create function public.read_schedule_template_version(target_workspace uuid, target_day date)
returns table (revision integer, slots jsonb, effective_from date)
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(v.revision, w.schedule_revision),
         coalesce(v.slots, case when public.schedule_template_is_valid(w.schedule_template) then w.schedule_template
                           else public.default_schedule_template() end),
         nullif(v.effective_from, date '0001-01-01')
  from public.workspaces as w
  left join lateral (
    select sv.revision, sv.slots, sv.effective_from
    from public.schedule_template_versions as sv
    where sv.workspace_id = w.id and sv.effective_from <= target_day
    order by sv.effective_from desc
    limit 1
  ) as v on true
  where w.id = target_workspace and w.owner_id = (select auth.uid());
$$;

revoke all on function public.read_schedule_template_version(uuid, date) from public, anon, authenticated;
grant execute on function public.read_schedule_template_version(uuid, date) to authenticated;

-- Versions are written through this RPC. Authentication and workspace
-- ownership are explicit because the function inserts under SECURITY DEFINER.
create function public.save_schedule_template_version(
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
    or not public.schedule_template_is_valid(template_slots) or octet_length(template_slots::text) > 48000 then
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

create or replace function public.move_publication_group(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid;
  workspace uuid;
  workspace_timezone text;
  template_revision integer;
  schedule_template jsonb;
  expected_template integer;
  target_date date;
  target_slot text;
  ids uuid[];
  expected_revisions integer[];
  selected_count integer;
  matched integer := 0;
  processed integer := 0;
  group_item uuid;
  release record;
  expected record;
  slot jsonb;
  slot_day integer;
  slot_time time;
  slot_format text;
  slot_platforms jsonb;
  slot_targets jsonb;
  target jsonb;
  occupant record;
  selected_platforms text[] := '{}';
  changed integer;
  current_release_id uuid;
  current_platform text;
  violated_constraint text;
  result jsonb;
begin
  uid := (select auth.uid());
  if uid is null then
    raise exception using errcode = 'PT403', message = 'access_denied';
  end if;

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;
  -- A missing target used to be indistinguishable from target = null and
  -- silently returned releases to reserve. Both keys are required; target may
  -- still be JSON null when the caller explicitly returns releases to reserve.
  if not (payload ? 'target') or not (payload ? 'templateRevision') then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;
  if jsonb_typeof(payload -> 'publications') is distinct from 'array' then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;
  selected_count := jsonb_array_length(payload -> 'publications');
  if selected_count < 1 or selected_count > 20 then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(payload -> 'publications') as item(value)
    where jsonb_typeof(item.value) <> 'object'
      or item.value ->> 'id' is null
      or item.value ->> 'revision' is null
      or jsonb_typeof(item.value -> 'id') <> 'string'
      or jsonb_typeof(item.value -> 'revision') <> 'number'
      or (item.value ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      or (case
           when (item.value ->> 'revision') !~ '^[0-9]+$' then true
           when length(item.value ->> 'revision') > 10 then true
           else (item.value ->> 'revision')::bigint > 2147483646
         end)
  ) then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;

  if jsonb_typeof(payload -> 'templateRevision') = 'null' then
    expected_template := null;
  else
    if jsonb_typeof(payload -> 'templateRevision') <> 'number'
      or (case
           when (payload ->> 'templateRevision') !~ '^[0-9]+$' then true
           when length(payload ->> 'templateRevision') > 10 then true
           else (payload ->> 'templateRevision')::bigint > 2147483646
         end)
    then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    expected_template := (payload ->> 'templateRevision')::integer;
  end if;

  select array_agg((item.value ->> 'id')::uuid order by item.ord),
         array_agg((item.value ->> 'revision')::integer order by item.ord)
    into ids, expected_revisions
    from jsonb_array_elements(payload -> 'publications') with ordinality as item(value, ord);

  if selected_count <> (select count(distinct id) from unnest(ids) as selected(id)) then
    raise exception using errcode = 'PT400', message = 'duplicate_ids';
  end if;

  -- Version writes lock the same workspace row before they change the timeline.
  select w.id, w.time_zone
    into workspace, workspace_timezone
    from public.workspaces w
   where w.owner_id = uid
   for share;
  if workspace is null then
    raise exception using errcode = 'PT403', message = 'access_denied';
  end if;

  if jsonb_typeof(payload -> 'target') = 'null' then
    target_date := null;
    target_slot := null;
  else
    if jsonb_typeof(payload -> 'target') <> 'object' then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    if (payload -> 'target' ->> 'date') is null
      or (payload -> 'target' ->> 'slot') is null
      or jsonb_typeof(payload -> 'target' -> 'date') <> 'string'
      or jsonb_typeof(payload -> 'target' -> 'slot') <> 'string'
    then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    if (payload -> 'target' ->> 'date') !~ '^\d{4}-\d{2}-\d{2}$'
      or (payload -> 'target' ->> 'date') like '0000-%'
      or (payload -> 'target' ->> 'slot') !~ '^[a-z0-9-]{1,64}$'
    then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    -- Validate the calendar date without letting a cast error escape as 22008.
    begin
      target_date := (payload -> 'target' ->> 'date')::date;
    exception when others then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end;
    target_slot := payload -> 'target' ->> 'slot';
    if target_date < (now() at time zone workspace_timezone)::date then
      raise exception using errcode = 'PT422', message = 'past_date';
    end if;
    if expected_template is null then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    select revision, slots into template_revision, schedule_template
      from public.read_schedule_template_version(workspace, target_date);
    if expected_template is distinct from template_revision then
      raise exception using errcode = 'PT412', message = 'template_changed';
    end if;
  end if;

  select count(*) into matched
    from public.publications p
   where p.workspace_id = workspace and p.id = any(ids);
  if matched <> selected_count then
    raise exception using errcode = 'PT404', message = 'not_found';
  end if;

  for release in
    select p.id, p.item_id, p.platform_key, p.publication_method, p.status,
           p.scheduled_on, p.schedule_slot, p.revision, ci.format as material_format
      from public.publications p
      join public.content_items ci
        on ci.workspace_id = p.workspace_id and ci.id = p.item_id
     where p.workspace_id = workspace and p.id = any(ids)
     order by p.id
  loop
    processed := processed + 1;

    if release.status = 'published' then
      raise exception using errcode = 'PT422', message = 'published',
        detail = jsonb_build_object(
          'publicationId', release.id, 'platformKey', release.platform_key
        )::text;
    end if;

    if target_date is null then
      if release.status <> 'scheduled' then
        raise exception using errcode = 'PT422', message = 'invalid_request',
          detail = jsonb_build_object('publicationId', release.id)::text;
      end if;
    elsif release.status not in ('reserve', 'scheduled') then
      raise exception using errcode = 'PT422', message = 'invalid_request',
        detail = jsonb_build_object('publicationId', release.id)::text;
    end if;

    if group_item is null then
      group_item := release.item_id;
    elsif group_item <> release.item_id then
      raise exception using errcode = 'PT422', message = 'mixed_materials';
    end if;

    if release.id <> all(ids) then
      raise exception using errcode = 'PT404', message = 'not_found';
    end if;
    if expected_revisions[array_position(ids, release.id)] <> release.revision then
      raise exception using errcode = 'PT412', message = 'release_changed',
        detail = jsonb_build_object('publicationId', release.id)::text;
    end if;

    if target_date is not null and release.platform_key = any(selected_platforms) then
      raise exception using errcode = 'PT400', message = 'duplicate_positions',
        detail = jsonb_build_object('platformKey', release.platform_key)::text;
    end if;
    if target_date is not null then
      selected_platforms := array_append(selected_platforms, release.platform_key);
    end if;

    if target_date is not null then
      if slot is null then
        select value into slot
          from jsonb_array_elements(coalesce(schedule_template, '[]'::jsonb)) as slot_value(value)
         where value ->> 'id' = target_slot
         limit 1;
        if slot is null then
          raise exception using errcode = 'PT422', message = 'slot_incompatible',
            detail = jsonb_build_object('slotId', target_slot, 'date', target_date)::text;
        end if;
        slot_day := coalesce((slot ->> 'day')::integer, -1);
        slot_time := (slot ->> 'time')::time;
        slot_format := slot ->> 'format';
        slot_platforms := slot -> 'platforms';
        slot_targets := slot -> 'targets';
        if date_trunc('week', target_date)::date + slot_day <> target_date then
          raise exception using errcode = 'PT422', message = 'slot_incompatible',
            detail = jsonb_build_object('slotId', target_slot, 'date', target_date)::text;
        end if;
      end if;

      if release.material_format <> slot_format then
        raise exception using errcode = 'PT422', message = 'slot_incompatible',
          detail = jsonb_build_object(
            'publicationId', release.id, 'platformKey', release.platform_key,
            'slotId', target_slot, 'date', target_date
          )::text;
      end if;
      if slot_platforms is null or not (slot_platforms ? release.platform_key) then
        raise exception using errcode = 'PT422', message = 'slot_incompatible',
          detail = jsonb_build_object(
            'publicationId', release.id, 'platformKey', release.platform_key,
            'slotId', target_slot, 'date', target_date
          )::text;
      end if;

      if slot_targets is not null
        and jsonb_typeof(slot_targets) = 'array'
        and jsonb_array_length(slot_targets) > 0
      then
        target := null;
        select value into target
          from jsonb_array_elements(slot_targets) as target_value(value)
         where value ->> 'platformKey' = release.platform_key
         limit 1;
        if target is null then
          raise exception using errcode = 'PT422', message = 'slot_incompatible',
            detail = jsonb_build_object(
              'publicationId', release.id, 'platformKey', release.platform_key,
              'slotId', target_slot, 'date', target_date
            )::text;
        end if;
        if target ->> 'method' is not null
          and (release.publication_method is null or target ->> 'method' <> release.publication_method)
        then
          raise exception using errcode = 'PT422', message = 'slot_incompatible',
            detail = jsonb_build_object(
              'publicationId', release.id, 'platformKey', release.platform_key,
              'slotId', target_slot, 'date', target_date
            )::text;
        end if;
      end if;

      if release.publication_method is not null
        and not public.publication_method_matches(
          release.platform_key, release.publication_method, release.material_format
        )
      then
        raise exception using errcode = 'PT422', message = 'slot_incompatible',
          detail = jsonb_build_object(
            'publicationId', release.id, 'platformKey', release.platform_key,
            'slotId', target_slot, 'date', target_date
          )::text;
      end if;

      select p2.id, p2.status into occupant
        from public.publications p2
       where p2.workspace_id = workspace
         and p2.scheduled_on = target_date
         and p2.schedule_slot = target_slot
         and p2.platform_key = release.platform_key
         and p2.status in ('scheduled', 'published')
         and p2.id <> all(ids)
       limit 1;
      if found then
        raise exception using errcode = 'PT409', message = 'position_occupied',
          detail = jsonb_build_object(
            'publicationId', release.id, 'platformKey', release.platform_key,
            'slotId', target_slot, 'date', target_date
          )::text;
      end if;
    end if;
  end loop;

  if processed <> selected_count or group_item is null then
    raise exception using errcode = 'PT404', message = 'not_found';
  end if;

  begin
    for expected in
      select items.expected_id, items.expected_revision
        from unnest(ids, expected_revisions) as items(expected_id, expected_revision)
       order by items.expected_id
    loop
      current_release_id := expected.expected_id;
      current_platform := null;
      select p.platform_key into current_platform
        from public.publications p
       where p.workspace_id = workspace and p.id = expected.expected_id;
      if target_date is null then
        update public.publications
           set status = 'reserve', scheduled_on = null, schedule_slot = null,
               scheduled_time = null, revision = revision + 1, updated_at = now()
         where workspace_id = workspace and id = expected.expected_id
           and revision = expected.expected_revision and status = 'scheduled';
      else
        update public.publications
           set status = 'scheduled', scheduled_on = target_date,
               schedule_slot = target_slot, scheduled_time = slot_time,
               revision = revision + 1, updated_at = now()
         where workspace_id = workspace and id = expected.expected_id
           and revision = expected.expected_revision
           and status in ('reserve', 'scheduled');
      end if;
      get diagnostics changed = row_count;
      if changed <> 1 then
        raise exception using errcode = 'PT412', message = 'release_changed',
          detail = jsonb_build_object('publicationId', expected.expected_id)::text;
      end if;
    end loop;
  exception when unique_violation then
    -- Distinguish the occupied-position indexes from the active-release key.
    -- If PostgreSQL does not report an index name, report a generic unique
    -- conflict instead of inventing a slot occupant.
    get stacked diagnostics violated_constraint = constraint_name;
    if violated_constraint in (
      'publications_unique_occupied_slot_platform',
      'publications_unique_scheduled_slot_platform'
    ) then
      raise exception using errcode = 'PT409', message = 'position_occupied',
        detail = jsonb_strip_nulls(jsonb_build_object(
          'publicationId', current_release_id,
          'platformKey', current_platform,
          'slotId', target_slot,
          'date', target_date
        ))::text;
    elsif violated_constraint in (
      'publications_one_active_method_idx',
      'publications_one_active_idx'
    ) then
      raise exception using errcode = 'PT409', message = 'active_method_conflict',
        detail = jsonb_strip_nulls(jsonb_build_object(
          'publicationId', current_release_id,
          'platformKey', current_platform
        ))::text;
    else
      raise exception using errcode = 'PT409', message = 'unique_conflict',
        detail = jsonb_strip_nulls(jsonb_build_object(
          'publicationId', current_release_id,
          'platformKey', current_platform,
          'constraint', violated_constraint
        ))::text;
    end if;
  end;

  select jsonb_agg(
           jsonb_build_object(
             'id', p.id,
             'item_id', p.item_id,
             'platform_key', p.platform_key,
             'revision', p.revision,
             'status', p.status,
             'scheduled_on', p.scheduled_on,
             'published_on', p.published_on,
             'published_url', p.published_url,
             'schedule_slot', p.schedule_slot,
             'scheduled_time', p.scheduled_time,
             'publication_method', p.publication_method
           )
           order by p.id
         )
    into result
    from public.publications p
   where p.workspace_id = workspace and p.id = any(ids);

  if result is null or jsonb_array_length(result) <> selected_count then
    raise exception using errcode = 'PT412', message = 'release_changed';
  end if;
  return result;
end;
$$;

create or replace function public.register_published_material(payload jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  ws public.workspaces%rowtype;
  material_id uuid := (payload->>'requestId')::uuid;
  fact date := (payload->>'publishedOn')::date;
  fmt text := payload->>'format';
  title_value text := nullif(btrim(payload->>'title'), '');
  plan jsonb := nullif(payload->'slot', 'null'::jsonb);
  plan_date date := (plan->>'date')::date;
  slots jsonb;
  template_version integer;
  slot_data jsonb;
  prior jsonb;
  target jsonb;
  platform text;
  method text;
  link text;
  occupied_index text;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' or material_id is null
    or payload - array['requestId','publishedOn','format','title','slot','targets'] <> '{}'::jsonb
    or fact is null or payload->>'publishedOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or fmt is null or fmt not in ('article','post','carousel','video')
    or length(title_value) > 160 or jsonb_typeof(payload->'title') not in ('null','string')
    or jsonb_typeof(payload->'targets') is distinct from 'array' then
    raise exception 'invalid_request';
  end if;
  if jsonb_array_length(payload->'targets') not between 1 and 25 then
    raise exception 'invalid_request';
  end if;

  -- Serialize retries and template changes. Existing occupancy index also
  -- arbitrates concurrent publication writers that do not lock the workspace.
  select * into ws from public.workspaces where owner_id = (select auth.uid()) for update;
  if not found then raise exception 'access_denied'; end if;
  select registration_request into prior from public.content_items
    where workspace_id = ws.id and id = material_id;
  if found then
    if prior = payload then return material_id; end if;
    raise exception 'request_conflict';
  end if;
  if fact > (now() at time zone ws.time_zone)::date then raise exception 'future_date'; end if;
  if plan is not null then
    if jsonb_typeof(plan) <> 'object' or plan_date is null
      or plan->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or plan->>'id' is null then raise exception 'invalid_request'; end if;
    select revision, template.slots into template_version, slots
      from public.read_schedule_template_version(ws.id, plan_date) as template;
    if plan->'revision' is distinct from to_jsonb(template_version) then
      raise exception 'template_changed';
    end if;
    select value into slot_data from jsonb_array_elements(slots) where value->>'id' = plan->>'id';
    if not found or slot_data->>'format' <> fmt
      or (slot_data->>'day')::int <> extract(isodow from plan_date)::int - 1 then
      raise exception 'slot_incompatible';
    end if;
  end if;

  insert into public.content_items(workspace_id,id,title,format,status,registration_request)
  values (ws.id,material_id,coalesce(title_value,slot_data->>'title','Внеплановая публикация'),fmt,'ready',payload);

  if exists (select 1 from jsonb_array_elements(payload->'targets') group by value->>'platformKey'
    having count(*) > 1) then raise exception 'duplicate_positions'; end if;
  for target in select value from jsonb_array_elements(payload->'targets') loop
    platform := target->>'platformKey';
    method := target->>'method';
    link := target->>'url';
    if not public.publication_method_matches(platform,method,fmt) then raise exception 'slot_incompatible'; end if;
    if link is not null and (length(link) > 2048 or link ~ '[[:space:][:cntrl:]]'
      or position(chr(92) in link) > 0
      or link !~* '^https://([[:alnum:]-]+([.][[:alnum:]-]+)*|\[[0-9a-f:]+\])(:[0-9]{1,5})?([/?#]|$)') then
      raise exception 'invalid_url';
    end if;
    if plan is not null and (not ((slot_data->'platforms') ? platform)
      or (jsonb_array_length(coalesce(slot_data->'targets','[]')) > 0 and not exists (
        select 1 from jsonb_array_elements(slot_data->'targets') as selected(value)
        where value->>'platformKey' = platform and (value->>'method' is null or value->>'method' = method)
      ))) then raise exception 'slot_incompatible'; end if;

    insert into public.content_variants(workspace_id,item_id,platform_key) values (ws.id,material_id,platform);
    insert into public.publications(workspace_id,item_id,platform_key,publication_method,status,
      published_on,published_url,scheduled_on,schedule_slot,scheduled_time)
    values (ws.id,material_id,platform,method,'published',fact,link,plan_date,
      slot_data->>'id',(slot_data->>'time')::time);
  end loop;
  return material_id;
exception when unique_violation then
  get stacked diagnostics occupied_index = constraint_name;
  if occupied_index = 'publications_unique_occupied_slot_platform' then raise exception 'position_occupied'; end if;
  raise;
end;
$$;

-- UI-02E.2B.1A — atomic multi-platform scheduling.
--
-- All checks and updates of one group run in a single PostgreSQL statement /
-- transaction. The function is SECURITY INVOKER: RLS and workspace ownership
-- apply to the caller. Anon and PUBLIC do not receive EXECUTE.
--
-- The publication-method/format catalogue is duplicated here for database
-- integrity. Keep publication_method_matches in sync with
-- src/lib/publication-methods.ts.

create function public.publication_method_matches(
  platform_key text, method text, material_format text
)
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when platform_key = 'instagram' and method = 'reels' then material_format = 'video'
    when platform_key = 'instagram' and method = 'stories' then material_format in ('video', 'carousel')
    when platform_key = 'instagram' and method = 'carousel' then material_format = 'carousel'
    when platform_key = 'instagram' and method = 'post' then material_format in ('carousel', 'video')
    when platform_key = 'vk' and method = 'clips' then material_format = 'video'
    when platform_key = 'vk' and method = 'carousel' then material_format = 'carousel'
    when platform_key = 'vk' and method = 'post' then material_format = 'post'
    when platform_key = 'tiktok' and method = 'video' then material_format = 'video'
    when platform_key = 'telegram' and method = 'post' then material_format = 'post'
    when platform_key = 'threads' and method = 'post' then material_format = 'post'
    when platform_key = 'dzen' and method = 'article' then material_format = 'article'
    when platform_key = 'youtube_shorts' and method = 'short' then material_format = 'video'
    else false
  end;
$$;

revoke all on function public.publication_method_matches(text, text, text)
  from public, anon, authenticated;
grant execute on function public.publication_method_matches(text, text, text) to authenticated;

-- The standard weekly template. Keep this literal in sync with
-- src/lib/schedule-template.ts (defaultSchedule); tests/default-schedule-sql.test.ts
-- parses this function and fails when the two definitions diverge.
create function public.default_schedule_template()
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $function$
  select $json$
[
  {
    "id": "mon-video",
    "day": 0,
    "title": "Эстетический ролик",
    "description": "Реализованный интерьер. Атмосфера, свет, материалы.",
    "time": "19:00",
    "format": "video",
    "platforms": ["instagram", "vk"]
  },
  {
    "id": "tue-carousel",
    "day": 1,
    "title": "Карусель",
    "description": "Архитектурные решения, материалы или полезная подборка.",
    "time": "12:00",
    "format": "carousel",
    "platforms": ["instagram", "vk"]
  },
  {
    "id": "tue-post",
    "day": 1,
    "title": "Пост к карусели",
    "description": "",
    "time": "12:00",
    "format": "post",
    "platforms": ["telegram"]
  },
  {
    "id": "wed-video",
    "day": 2,
    "title": "Познавательный ролик",
    "description": "Интересная деталь, материал, мебель или сравнение решений.",
    "time": "19:00",
    "format": "video",
    "platforms": ["instagram", "vk"]
  },
  {
    "id": "thu-article",
    "day": 3,
    "title": "Экспертная статья",
    "description": "Подробное раскрытие профессиональной темы.",
    "time": "12:00",
    "format": "article",
    "platforms": ["dzen"]
  },
  {
    "id": "thu-post",
    "day": 3,
    "title": "Пост к статье",
    "description": "",
    "time": "12:00",
    "format": "post",
    "platforms": ["telegram"]
  },
  {
    "id": "fri-video",
    "day": 4,
    "title": "Экспертный ролик",
    "description": "Разбор собственного проекта с авторской озвучкой.",
    "time": "19:00",
    "format": "video",
    "platforms": ["instagram", "vk"]
  },
  {
    "id": "sat-carousel",
    "day": 5,
    "title": "Карусель",
    "description": "Портфолио, интерьерная композиция или история проекта.",
    "time": "11:00",
    "format": "carousel",
    "platforms": ["instagram", "vk"]
  },
  {
    "id": "sat-post",
    "day": 5,
    "title": "Пост к карусели",
    "description": "",
    "time": "11:00",
    "format": "post",
    "platforms": ["telegram"]
  },
  {
    "id": "threads-0",
    "day": 0,
    "title": "Пост в Threads",
    "description": "",
    "time": "09:00",
    "format": "post",
    "platforms": ["threads"]
  },
  {
    "id": "threads-1",
    "day": 1,
    "title": "Пост в Threads",
    "description": "",
    "time": "09:00",
    "format": "post",
    "platforms": ["threads"]
  },
  {
    "id": "threads-2",
    "day": 2,
    "title": "Пост в Threads",
    "description": "",
    "time": "09:00",
    "format": "post",
    "platforms": ["threads"]
  },
  {
    "id": "threads-3",
    "day": 3,
    "title": "Пост в Threads",
    "description": "",
    "time": "09:00",
    "format": "post",
    "platforms": ["threads"]
  },
  {
    "id": "threads-4",
    "day": 4,
    "title": "Пост в Threads",
    "description": "",
    "time": "09:00",
    "format": "post",
    "platforms": ["threads"]
  }
]
  $json$::jsonb;
$function$;

revoke all on function public.default_schedule_template() from public, anon, authenticated;
grant execute on function public.default_schedule_template() to authenticated;

-- Mirrors templateSchema from src/lib/schedule-template.ts. A malformed stored
-- template falls back to the standard template instead of producing an
-- unstructured cast error inside move_publication_group.
create function public.schedule_template_is_valid(template jsonb)
returns boolean
language plpgsql
immutable
security invoker
set search_path = ''
as $function$
declare
  slot jsonb;
  target jsonb;
  platforms jsonb;
  targets jsonb;
  platform_count integer;
  target_count integer;
  slot_id text;
  slot_format text;
  seen_ids text[] := '{}';
begin
  if template is null or jsonb_typeof(template) is distinct from 'array' then
    return false;
  end if;
  if jsonb_array_length(template) > 40 then
    return false;
  end if;

  for slot in select value from jsonb_array_elements(template) loop
    if jsonb_typeof(slot) is distinct from 'object' then
      return false;
    end if;

    slot_id := slot ->> 'id';
    if slot_id is null or slot_id !~ '^[a-z0-9-]{1,64}$' then
      return false;
    end if;
    if slot_id = any(seen_ids) then
      return false;
    end if;
    seen_ids := array_append(seen_ids, slot_id);

    if jsonb_typeof(slot -> 'day') is distinct from 'number' then
      return false;
    end if;
    if (case
         when (slot ->> 'day') ~ '^-?[0-9]+(\.[0-9]+)?$'
           then (slot ->> 'day')::numeric <> trunc((slot ->> 'day')::numeric)
             or (slot ->> 'day')::numeric < 0
             or (slot ->> 'day')::numeric > 6
         else true
       end) then
      return false;
    end if;

    if jsonb_typeof(slot -> 'title') is distinct from 'string'
      or char_length(btrim(slot ->> 'title')) not between 1 and 100 then
      return false;
    end if;
    if jsonb_typeof(slot -> 'description') is distinct from 'string'
      or char_length(btrim(slot ->> 'description')) > 220 then
      return false;
    end if;
    if jsonb_typeof(slot -> 'time') is distinct from 'string'
      or (slot ->> 'time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      return false;
    end if;

    slot_format := slot ->> 'format';
    if jsonb_typeof(slot -> 'format') is distinct from 'string'
      or slot_format is null
      or slot_format not in ('article', 'post', 'carousel', 'video') then
      return false;
    end if;

    platforms := slot -> 'platforms';
    if jsonb_typeof(platforms) is distinct from 'array' then
      return false;
    end if;
    platform_count := jsonb_array_length(platforms);
    if platform_count < 1 or platform_count > 20 then
      return false;
    end if;
    if exists (
      select 1
      from jsonb_array_elements(platforms) as platform(value)
      where jsonb_typeof(platform.value) is distinct from 'string'
        or (platform.value #>> '{}') !~ '^[a-z][a-z0-9_]{0,47}$'
    ) then
      return false;
    end if;
    if (select count(distinct (platform.value #>> '{}'))
          from jsonb_array_elements(platforms) as platform(value)) <> platform_count then
      return false;
    end if;

    if slot ? 'targets' then
      targets := slot -> 'targets';
      if jsonb_typeof(targets) is distinct from 'array' then
        return false;
      end if;
      target_count := jsonb_array_length(targets);
      if target_count < 1 or target_count > 20 or target_count <> platform_count then
        return false;
      end if;
      for target in select value from jsonb_array_elements(targets) loop
        if jsonb_typeof(target) is distinct from 'object' then
          return false;
        end if;
        if jsonb_typeof(target -> 'platformKey') is distinct from 'string'
          or (target ->> 'platformKey') !~ '^[a-z][a-z0-9_]{0,47}$' then
          return false;
        end if;
        if not (platforms ? (target ->> 'platformKey')) then
          return false;
        end if;
        if not (target ? 'method') then
          return false;
        end if;
        if jsonb_typeof(target -> 'method') is distinct from 'null' then
          if jsonb_typeof(target -> 'method') is distinct from 'string'
            or (target ->> 'method') not in ('reels', 'stories', 'carousel', 'post', 'clips', 'video', 'article', 'short') then
            return false;
          end if;
          if not public.publication_method_matches(
            target ->> 'platformKey', target ->> 'method', slot_format
          ) then
            return false;
          end if;
        end if;
      end loop;
      if (select count(distinct (target.value ->> 'platformKey'))
            from jsonb_array_elements(targets) as target(value)) <> target_count then
        return false;
      end if;
    end if;
  end loop;

  return true;
end;
$function$;

revoke all on function public.schedule_template_is_valid(jsonb) from public, anon, authenticated;
grant execute on function public.schedule_template_is_valid(jsonb) to authenticated;

create function public.move_publication_group(payload jsonb)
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

  -- Keep the template revision stable for the duration of the group operation.
  -- saveScheduleTemplate updates this row, so it waits for the share lock.
  -- NULL means the standard template; [] stays an intentionally empty template;
  -- a valid stored template wins; malformed JSON falls back to the standard
  -- template, matching readScheduleTemplate and parseScheduleTemplate.
  select w.id, w.time_zone, w.schedule_revision,
         case
           when w.schedule_template is null then public.default_schedule_template()
           when public.schedule_template_is_valid(w.schedule_template) then w.schedule_template
           else public.default_schedule_template()
         end
    into workspace, workspace_timezone, template_revision, schedule_template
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

revoke all on function public.move_publication_group(jsonb)
  from public, anon, authenticated;
grant execute on function public.move_publication_group(jsonb) to authenticated;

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
  result jsonb;
begin
  uid := (select auth.uid());
  if uid is null then
    raise exception using errcode = 'PT403', message = 'access_denied';
  end if;

  if payload is null or jsonb_typeof(payload) <> 'object' then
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
      or (item.value ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      or (item.value ->> 'revision') !~ '^[0-9]+$'
      or (item.value ->> 'revision')::bigint > 2147483646
  ) then
    raise exception using errcode = 'PT400', message = 'invalid_request';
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
  select w.id, w.time_zone, w.schedule_revision, w.schedule_template
    into workspace, workspace_timezone, template_revision, schedule_template
    from public.workspaces w
   where w.owner_id = uid
   for share;
  if workspace is null then
    raise exception using errcode = 'PT403', message = 'access_denied';
  end if;

  if payload -> 'target' is null or jsonb_typeof(payload -> 'target') = 'null' then
    target_date := null;
    target_slot := null;
  else
    if jsonb_typeof(payload -> 'target') <> 'object' then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    if (payload -> 'target' ->> 'date') is null or (payload -> 'target' ->> 'slot') is null then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    if (payload -> 'target' ->> 'date') !~ '^\d{4}-\d{2}-\d{2}$'
      or (payload -> 'target' ->> 'slot') !~ '^[a-z0-9-]{1,64}$'
    then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    target_date := (payload -> 'target' ->> 'date')::date;
    target_slot := payload -> 'target' ->> 'slot';
    if target_date < (now() at time zone workspace_timezone)::date then
      raise exception using errcode = 'PT422', message = 'past_date';
    end if;
    if (payload ->> 'templateRevision') is null
      or (payload ->> 'templateRevision') !~ '^[0-9]+$'
    then
      raise exception using errcode = 'PT400', message = 'invalid_request';
    end if;
    expected_template := (payload ->> 'templateRevision')::integer;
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
    raise exception using errcode = 'PT409', message = 'position_occupied';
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

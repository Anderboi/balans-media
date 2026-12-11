-- Material creation and slot assignment commit together.
create function public.schedule_ready_video(
  request_id uuid,
  video_title text,
  slot_date date,
  slot_id text,
  template_revision integer,
  platform_keys text[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace public.workspaces%rowtype;
  template record;
  slot jsonb;
  keys text[];
  receipt jsonb;
  previous_receipt jsonb;
  releases jsonb;
begin
  video_title := btrim(video_title);
  if request_id is null or video_title is null or video_title !~ '[^[:space:]]'
    or length(video_title) > 160 or slot_date is null
    or slot_id is null or slot_id !~ '^[a-z0-9-]{1,64}$'
    or template_revision is null or template_revision not between 0 and 2147483646
    or coalesce(cardinality(platform_keys), 0) not between 1 and 20 then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;
  select array_agg(distinct platform order by platform) into keys from unnest(platform_keys) as p(platform);
  if cardinality(keys) <> cardinality(platform_keys)
    or exists (select from unnest(keys) as p(platform) where platform is null or platform !~ '^[a-z][a-z0-9_]{0,47}$') then
    raise exception using errcode = 'PT400', message = 'invalid_request';
  end if;

  select * into workspace from public.workspaces where owner_id = (select auth.uid()) for update;
  if not found then raise exception using errcode = 'PT403', message = 'access_denied'; end if;
  receipt := jsonb_build_object('kind', 'schedule_ready_video', 'title', video_title,
    'date', slot_date, 'slot', slot_id, 'templateRevision', template_revision, 'platforms', keys);
  select registration_request into previous_receipt from public.content_items
    where workspace_id = workspace.id and id = request_id;
  if found then
    if previous_receipt = receipt then return request_id; end if;
    raise exception using errcode = 'PT409', message = 'request_conflict';
  end if;
  if slot_date < (now() at time zone workspace.time_zone)::date then
    raise exception using errcode = 'PT422', message = 'past_date';
  end if;

  select * into template from public.read_schedule_template_version(workspace.id, slot_date);
  if template.revision is distinct from template_revision then
    raise exception using errcode = 'PT412', message = 'template_changed';
  end if;
  select value into slot from jsonb_array_elements(template.slots) as candidate(value)
    where value ->> 'id' = slot_id;
  if not found or slot ->> 'format' <> 'video' or not ((slot -> 'platforms') ?& keys) then
    raise exception using errcode = 'PT422', message = 'slot_incompatible';
  end if;

  insert into public.content_items(workspace_id, id, title, format, status, registration_request)
    values(workspace.id, request_id, video_title, 'video', 'ready', receipt);
  insert into public.content_variants(workspace_id, item_id, platform_key)
    select workspace.id, request_id, platform from unnest(keys) as p(platform);

  -- The shared assignment RPC checks slot rules and occupancy, and takes the
  -- time from the week template. These provisional rows are transaction-local.
  with created as (
    insert into public.publications(workspace_id, item_id, platform_key, status, publication_method)
      select workspace.id, request_id, platform, 'reserve', target.value ->> 'method'
      from unnest(keys) as p(platform)
      left join lateral jsonb_array_elements(slot -> 'targets') as target(value)
        on target.value ->> 'platformKey' = p.platform
      returning id, revision
  )
  select jsonb_agg(jsonb_build_object('id', id, 'revision', revision)) into releases from created;

  perform public.move_publication_group(jsonb_build_object(
    'templateRevision', template_revision,
    'target', jsonb_build_object('date', slot_date, 'slot', slot_id),
    'publications', releases
  ));
  return request_id;
end;
$$;

revoke all on function public.schedule_ready_video(uuid, text, date, text, integer, text[]) from public, anon, authenticated;
grant execute on function public.schedule_ready_video(uuid, text, date, text, integer, text[]) to authenticated;

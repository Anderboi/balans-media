-- Keep the normal Studio payload rules for editable materials. A directly
-- registered material may also consist of metadata alone.
alter table public.content_items add column registration_request jsonb
  check (registration_request is null or (jsonb_typeof(registration_request) = 'object'
    and octet_length(registration_request::text) <= 65536));
grant insert (registration_request) on public.content_items to authenticated;

alter table public.content_items
  drop constraint content_items_montage_payload_check,
  add constraint content_items_montage_payload_check check (
    (registration_request is not null and document is null and video_montage is null and source_url is null and text_body = '')
    or (format = 'article' and document is not null
      and document ->> 'type' is not distinct from 'doc' and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and source_url is null and document is null)
    or (format = 'video' and document is null and text_body = ''
      and (source_url is not null or status = 'draft' or video_montage is not null))
    or (format = 'carousel' and text_body = '' and (
      (document is null and source_url is not null)
      or (document is not null and document ->> 'type' is not distinct from 'carousel'
        and octet_length(document::text) <= 131072
        and case when jsonb_typeof(document -> 'slides') = 'array'
          then jsonb_array_length(document -> 'slides') between 1 and 20
          else false end)
    ))
  );

alter table public.publications drop constraint publications_check,
  add constraint publications_check check (
    (status = 'reserve' and scheduled_on is null and published_on is null and published_url is null)
    or (status = 'scheduled' and scheduled_on is not null and published_on is null and published_url is null)
    or (status = 'published' and published_on is not null)
  );
grant insert (schedule_slot, scheduled_time) on public.publications to authenticated;

create function public.register_published_material(payload jsonb)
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
    if plan->'revision' is distinct from to_jsonb(ws.schedule_revision) then
      raise exception 'template_changed';
    end if;
    slots := case when public.schedule_template_is_valid(ws.schedule_template)
      then ws.schedule_template else public.default_schedule_template() end;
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
revoke all on function public.register_published_material(jsonb) from public, anon, authenticated;
grant execute on function public.register_published_material(jsonb) to authenticated;

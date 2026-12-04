alter table public.content_items
  drop constraint content_items_montage_payload_check,
  add constraint content_items_montage_payload_check check (
    (format = 'article' and document is not null
      and document ->> 'type' is not distinct from 'doc' and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and source_url is null and document is null)
    or (format = 'video' and document is null and text_body = ''
      and (source_url is not null or status = 'draft' or nullif(video_montage #>> '{output,path}', '') is not null))
    or (format = 'carousel' and text_body = '' and (
      (document is null and source_url is not null)
      or (document is not null and document ->> 'type' is not distinct from 'carousel'
        and octet_length(document::text) <= 131072
        and case when jsonb_typeof(document -> 'slides') = 'array'
          then jsonb_array_length(document -> 'slides') between 1 and 20
          else false end)
    ))
  );

create function public.import_material_into_reserve(item jsonb, platform_keys text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  material_workspace uuid := (item ->> 'workspace_id')::uuid;
  material_id uuid := (item ->> 'id')::uuid;
begin
  if coalesce(cardinality(platform_keys), 0) not between 1 and 25 then
    raise exception 'Choose one or more platforms';
  end if;

  insert into public.content_items (
    workspace_id, id, title, status, format, package_id, idea_id, source_url, document, text_body
  )
  values (
    material_workspace, material_id, item ->> 'title', item ->> 'status', item ->> 'format',
    (item ->> 'package_id')::uuid, (item ->> 'idea_id')::uuid, item ->> 'source_url',
    nullif(item -> 'document', 'null'::jsonb), item ->> 'text_body'
  )
  on conflict (workspace_id, id) do nothing;

  if not found then
    return;
  end if;

  insert into public.content_variants (workspace_id, item_id, platform_key)
  select material_workspace, material_id, platform_key
  from (select distinct unnest(platform_keys) as platform_key) as selected;

  insert into public.publications (workspace_id, item_id, platform_key, status)
  select material_workspace, material_id, platform_key, 'reserve'
  from (select distinct unnest(platform_keys) as platform_key) as selected;
end;
$$;

revoke all on function public.import_material_into_reserve(jsonb, text[]) from public, anon, authenticated;
grant execute on function public.import_material_into_reserve(jsonb, text[]) to authenticated;

-- Store references to files within the user's working folder.
alter table public.content_items add column local_video_path text
  check (local_video_path is null or (
    format = 'video'
    and char_length(local_video_path) between 1 and 512
    and local_video_path !~ '(^|/)(\.{1,2})?(/|$)'
    and local_video_path !~ '[[:cntrl:]<>:"|?*]'
    and position(chr(92) in local_video_path) = 0
    and local_video_path ~* '\.(mp4|m4v|mov|webm)$'
  ));
grant insert (local_video_path) on public.content_items to authenticated;

alter table public.content_items
  drop constraint content_items_montage_payload_check,
  add constraint content_items_montage_payload_check check (
    (registration_request is not null and document is null and video_montage is null and source_url is null and text_body = '')
    or (format = 'article' and document is not null
      and document ->> 'type' is not distinct from 'doc' and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and source_url is null and document is null)
    or (format = 'video' and document is null and text_body = ''
      and (source_url is not null or status = 'draft' or video_montage is not null or local_video_path is not null))
    or (format = 'carousel' and text_body = '' and (
      (document is null and source_url is not null)
      or (document is not null and document ->> 'type' is not distinct from 'carousel'
        and octet_length(document::text) <= 131072
        and case when jsonb_typeof(document -> 'slides') = 'array'
          then jsonb_array_length(document -> 'slides') between 1 and 20
          else false end)
    ))
  );

-- Require the new overload for a local import. Older clients use the wrapper
-- below, preventing a path from silently disappearing if the database is old.
create function public.import_material_into_reserve(
  item jsonb, platform_keys text[], publication_methods text[], video_path text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  material_workspace uuid := (item ->> 'workspace_id')::uuid;
  material_id uuid := (item ->> 'id')::uuid;
begin
  if platform_keys is null or coalesce(cardinality(platform_keys), 0) not between 1 and 25 then
    raise exception 'Choose one or more platforms';
  end if;
  if publication_methods is null or cardinality(publication_methods) <> cardinality(platform_keys) then
    raise exception 'Publication methods must match platforms';
  end if;

  if video_path is not null and exists (
    select 1 from unnest(platform_keys, publication_methods) as methods(platform, method)
    where method is null or not public.publication_method_matches(platform, method, item ->> 'format')
  ) then
    raise exception 'Choose a compatible publication method for each platform';
  end if;

  insert into public.content_items (
    workspace_id, id, title, status, format, package_id, idea_id, source_url, document, text_body, local_video_path
  )
  values (
    material_workspace, material_id, item ->> 'title', item ->> 'status', item ->> 'format',
    (item ->> 'package_id')::uuid, (item ->> 'idea_id')::uuid, item ->> 'source_url',
    nullif(item -> 'document', 'null'::jsonb), item ->> 'text_body', video_path
  )
  on conflict (workspace_id, id) do nothing;

  if not found then
    return;
  end if;

  insert into public.content_variants (workspace_id, item_id, platform_key)
  select material_workspace, material_id, platform_key
  from (select distinct unnest(platform_keys) as platform_key) as selected;

  insert into public.publications (
    workspace_id, item_id, platform_key, status, publication_method
  )
  select material_workspace, material_id, platform_key, 'reserve', publication_method
  from (
    select distinct on (platform_key) platform_key, publication_method
    from unnest(platform_keys, publication_methods) as selected(platform_key, publication_method)
  ) as selected;
end;
$$;

revoke all on function public.import_material_into_reserve(jsonb, text[], text[], text)
  from public, anon, authenticated;
grant execute on function public.import_material_into_reserve(jsonb, text[], text[], text) to authenticated;

create or replace function public.import_material_into_reserve(
  item jsonb, platform_keys text[], publication_methods text[]
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select public.import_material_into_reserve(item, platform_keys, publication_methods, null::text);
$$;

revoke all on function public.import_material_into_reserve(jsonb, text[], text[])
  from public, anon, authenticated;
grant execute on function public.import_material_into_reserve(jsonb, text[], text[]) to authenticated;

-- UI-02E.2B — publication methods, slot targets and multiple active releases.
--
-- Existing publications have publication_method = null (legacy). No method is
-- guessed for them. The new active index allows Reels and Stories for the same
-- material on one platform while still preventing two releases with the same
-- method. The occupancy index from UI-02E.2A is intentionally unchanged:
-- one weekly-template position is still identified by workspace, date, slot and
-- platform, because one slot has one target per platform.
--
-- Before applying, run supabase/checks/ui02e2b_method_active_conflicts.sql.

alter table public.publications
  add column publication_method text;

alter table public.publications
  add constraint publications_method_key_check check (
    publication_method is null or publication_method ~ '^[a-z][a-z0-9_]{0,31}$'
  ),
  add constraint publications_method_platform_check check (
    publication_method is null or (platform_key, publication_method) in (
      ('instagram', 'reels'), ('instagram', 'stories'), ('instagram', 'carousel'), ('instagram', 'post'),
      ('vk', 'clips'), ('vk', 'carousel'), ('vk', 'post'),
      ('tiktok', 'video'),
      ('telegram', 'post'),
      ('threads', 'post'),
      ('dzen', 'article'),
      ('youtube_shorts', 'short')
    )
  );

grant insert (publication_method), update (publication_method) on public.publications to authenticated;

-- Replace the active release key. create before drop: a failed build leaves the
-- previous protection in place. coalesce keeps legacy rows in one bucket so two
-- rows without a method cannot both be active.
create unique index publications_one_active_method_idx
  on public.publications (workspace_id, item_id, platform_key, coalesce(publication_method, ''))
  where status in ('reserve', 'scheduled');

drop index if exists public.publications_one_active_idx;

-- Import into reserve with explicit methods. The two-argument wrapper below
-- remains for clients that do not know methods yet.
create function public.import_material_into_reserve(
  item jsonb, platform_keys text[], publication_methods text[]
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

revoke all on function public.import_material_into_reserve(jsonb, text[], text[])
  from public, anon, authenticated;
grant execute on function public.import_material_into_reserve(jsonb, text[], text[]) to authenticated;

create or replace function public.import_material_into_reserve(item jsonb, platform_keys text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.import_material_into_reserve(
    item,
    platform_keys,
    array_fill(null::text, array[coalesce(cardinality(platform_keys), 0)])
  );
end;
$$;

revoke all on function public.import_material_into_reserve(jsonb, text[])
  from public, anon, authenticated;
grant execute on function public.import_material_into_reserve(jsonb, text[]) to authenticated;

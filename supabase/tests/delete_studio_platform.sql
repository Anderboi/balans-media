-- Run with the migration installed and an administrator role.
begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  item uuid := gen_random_uuid();
  platform text;
  created_at timestamptz := now();
begin
  if has_function_privilege('anon', 'public.delete_studio_platform(uuid,text,integer,timestamptz)', 'execute')
    or has_table_privilege('authenticated', 'public.content_variants', 'delete')
  then raise exception 'Unexpected delete permissions'; end if;

  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b);
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.content_items (workspace_id, id, format, title)
    values (workspace_a, item, 'video', 'Материал');
  insert into public.content_variants (workspace_id, item_id, platform_key, text_body)
    select workspace_a, item, key, 'Текст' from unnest(array['instagram', 'vk', 'tiktok', 'youtube_shorts']) as p(key);
  insert into public.publications (
    workspace_id, item_id, platform_key, status, scheduled_on, schedule_slot, scheduled_time,
    publication_method, published_on
  ) values
    (workspace_a, item, 'instagram', 'reserve', null, null, null, 'reels', null),
    (workspace_a, item, 'vk', 'scheduled', '2026-12-11', 'fri-video', '19:00', 'clips', null),
    (workspace_a, item, 'tiktok', 'published', null, null, null, 'video', '2026-12-10'),
    (workspace_a, item, 'tiktok', 'reserve', null, null, null, 'video', null);

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  if public.delete_studio_platform(item, 'instagram', 0, created_at) <> 'missing' then
    raise exception 'Foreign variant was accessible';
  end if;

  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  if public.delete_studio_platform(item, 'instagram', 1, created_at) <> 'changed' then raise exception 'Stale variant'; end if;
  if public.delete_studio_platform(item, 'instagram', 0, created_at - interval '1 second') <> 'changed' then
    raise exception 'Old generation matched a replacement variant';
  end if;
  if public.delete_studio_platform(item, 'tiktok', 0, created_at) <> 'published' then raise exception 'Published variant'; end if;
  foreach platform in array array['instagram', 'vk', 'youtube_shorts'] loop
    if public.delete_studio_platform(item, platform, 0, created_at) <> 'deleted' then
      raise exception 'Could not remove %', platform;
    end if;
    if public.delete_studio_platform(item, platform, 0, created_at) <> 'missing' then
      raise exception 'Retry did not report missing %', platform;
    end if;
  end loop;
  if (select count(*) from public.content_variants where item_id = item and platform_key = 'tiktok' and text_body = 'Текст') <> 1
    or (select count(*) from public.content_variants where item_id = item) <> 1
    or (select count(*) from public.publications where item_id = item and platform_key = 'tiktok') <> 2
    or (select count(*) from public.publications where item_id = item) <> 2
    or not exists (select 1 from public.content_items where id = item)
  then raise exception 'Deletion did not preserve the material and its other variant'; end if;
end;
$$;

rollback;

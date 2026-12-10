-- UI-02E.2B — publication methods, slot targets and active-release uniqueness.
-- Manual test: run with an administrator role against a database where
-- supabase/migrations/20261210120000_publication_methods.sql has been applied.
-- The transaction is rolled back; no rows remain.
--
-- Run supabase/checks/ui02e2b_method_active_conflicts.sql before the migration.

begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  workspace_b uuid;
  reels_item uuid := gen_random_uuid();
  slot_reels_item uuid := gen_random_uuid();
  slot_stories_item uuid := gen_random_uuid();
  blocked_item uuid := gen_random_uuid();
  imported_item uuid := gen_random_uuid();
  legacy_import_item uuid := gen_random_uuid();
  reels_id uuid := gen_random_uuid();
  changed integer;
begin
  if not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'publications' and column_name = 'publication_method')
  then raise exception 'publication_method column is missing; apply the UI-02E.2B migration first'; end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public'
    and indexname = 'publications_one_active_method_idx')
  then raise exception 'Active method index is missing'; end if;
  if exists (select 1 from pg_indexes where schemaname = 'public'
    and indexname = 'publications_one_active_idx')
  then raise exception 'Old active release index still exists'; end if;

  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;

  insert into public.content_items (workspace_id, id, title, format, source_url) values
    (workspace_a, reels_item, 'Ролик с методами', 'video', 'https://example.org/reels'),
    (workspace_a, slot_reels_item, 'Ролик для Reels', 'video', 'https://example.org/slot-reels'),
    (workspace_a, slot_stories_item, 'Ролик для Stories', 'video', 'https://example.org/slot-stories'),
    (workspace_a, blocked_item, 'Ролик для занятой позиции', 'video', 'https://example.org/blocked');

  insert into public.content_variants (workspace_id, item_id, platform_key) values
    (workspace_a, reels_item, 'instagram'),
    (workspace_a, reels_item, 'dzen'),
    (workspace_a, slot_reels_item, 'instagram'),
    (workspace_a, slot_stories_item, 'instagram'),
    (workspace_a, blocked_item, 'instagram');

  -- Supported platform + method pairs are accepted.
  insert into public.publications (workspace_id, id, item_id, platform_key, status, publication_method)
  values (workspace_a, reels_id, reels_item, 'instagram', 'reserve', 'reels');
  if (select publication_method from public.publications where id = reels_id) is distinct from 'reels'
  then raise exception 'Publication method was not stored'; end if;

  -- An unsupported pair is rejected by the database.
  begin
    insert into public.publications (workspace_id, item_id, platform_key, status, publication_method)
    values (workspace_a, reels_item, 'dzen', 'reserve', 'reels');
    raise exception 'Unsupported platform + method pair was accepted';
  exception when check_violation then null;
  end;

  -- Reels and Stories may coexist for one material on one platform.
  insert into public.publications (workspace_id, item_id, platform_key, status, publication_method)
  values (workspace_a, reels_item, 'instagram', 'reserve', 'stories');
  if (select count(*) from public.publications
    where item_id = reels_item and platform_key = 'instagram' and status = 'reserve') <> 2
  then raise exception 'Reels and Stories could not coexist'; end if;

  -- Two active releases with the same method are still rejected.
  begin
    insert into public.publications (workspace_id, item_id, platform_key, status, publication_method)
    values (workspace_a, reels_item, 'instagram', 'reserve', 'reels');
    raise exception 'Duplicate active method was accepted';
  exception when unique_violation then null;
  end;

  -- Legacy rows (null method) stay in one bucket and coexist with an explicit method.
  insert into public.publications (workspace_id, item_id, platform_key, status, publication_method)
  values (workspace_a, reels_item, 'instagram', 'reserve', null);
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Legacy method could not coexist with an explicit method'; end if;
  begin
    insert into public.publications (workspace_id, item_id, platform_key, status, publication_method)
    values (workspace_a, reels_item, 'instagram', 'reserve', null);
    raise exception 'Two legacy active releases were accepted';
  exception when unique_violation then null;
  end;

  -- Occupancy still uses workspace + date + slot + platform, not method.
  insert into public.publications (workspace_id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time, publication_method)
  values (workspace_a, slot_reels_item, 'instagram', 'scheduled',
    '2026-12-07', 'mon-video', '19:00', 'reels');
  insert into public.publications (workspace_id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time, publication_method)
  values (workspace_a, slot_stories_item, 'instagram', 'scheduled',
    '2026-12-07', 'stories-mon', '12:00', 'stories');
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Stories could not occupy a separate slot'; end if;
  begin
    insert into public.publications (workspace_id, item_id, platform_key, status,
      scheduled_on, schedule_slot, scheduled_time, publication_method)
    values (workspace_a, blocked_item, 'instagram', 'scheduled',
      '2026-12-07', 'mon-video', '19:00', 'stories');
    raise exception 'A second method occupied the same slot position';
  exception when unique_violation then null;
  end;

  -- Publishing keeps the method and the occupied position.
  update public.publications set status = 'published', published_on = '2026-12-07',
    published_url = 'https://example.org/published', revision = 1
    where item_id = slot_reels_item and platform_key = 'instagram' and status = 'scheduled';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Scheduled release could not be published'; end if;
  if (select publication_method from public.publications
      where item_id = slot_reels_item and status = 'published') is distinct from 'reels'
  then raise exception 'Publishing changed the publication method'; end if;
  if (select schedule_slot from public.publications
      where item_id = slot_reels_item and status = 'published') is distinct from 'mon-video'
  then raise exception 'Publishing cleared the occupied slot'; end if;

  -- Import with methods creates one reserve release per platform with its method.
  perform public.import_material_into_reserve(
    jsonb_build_object(
      'workspace_id', workspace_a, 'id', imported_item, 'title', 'Импорт с методами',
      'status', 'ready', 'format', 'video', 'package_id', null, 'idea_id', null,
      'source_url', 'https://example.org/imported', 'document', null, 'text_body', ''
    ),
    array['instagram', 'vk', 'tiktok'],
    array['reels', 'clips', 'video']
  );
  if (select count(*) from public.publications where item_id = imported_item) <> 3
    then raise exception 'Import did not create three releases'; end if;
  if (select publication_method from public.publications
      where item_id = imported_item and platform_key = 'instagram') is distinct from 'reels'
    or (select publication_method from public.publications
      where item_id = imported_item and platform_key = 'vk') is distinct from 'clips'
    or (select publication_method from public.publications
      where item_id = imported_item and platform_key = 'tiktok') is distinct from 'video'
  then raise exception 'Import stored wrong publication methods'; end if;

  -- The legacy two-argument import keeps null methods.
  perform public.import_material_into_reserve(
    jsonb_build_object(
      'workspace_id', workspace_a, 'id', legacy_import_item, 'title', 'Импорт без методов',
      'status', 'draft', 'format', 'post', 'package_id', null, 'idea_id', null,
      'source_url', null, 'document', null, 'text_body', 'Текст'
    ),
    array['telegram']
  );
  if (select publication_method from public.publications where item_id = legacy_import_item)
    is not null
  then raise exception 'Legacy import invented a publication method'; end if;

  -- Another workspace cannot see these releases.
  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b) returning id into workspace_b;
  if exists (select 1 from public.publications where workspace_id = workspace_a)
    then raise exception 'Another account can see publication methods'; end if;
end;
$$;

rollback;

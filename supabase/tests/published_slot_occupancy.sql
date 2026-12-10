-- UI-02E.2A — occupied slot invariant.
-- Manual test: run with an administrator role against a database where
-- supabase/migrations/20261210090000_enforce_published_slot_occupancy.sql
-- has been applied. The transaction is rolled back; no rows remain.
--
-- Run supabase/checks/ui02e2a_slot_occupancy_conflicts.sql before the migration.

begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  workspace_b uuid;
  item_published uuid := gen_random_uuid();
  item_new uuid := gen_random_uuid();
  item_other_date uuid := gen_random_uuid();
  item_other_platform uuid := gen_random_uuid();
  item_free uuid := gen_random_uuid();
  item_outside_a uuid := gen_random_uuid();
  item_outside_b uuid := gen_random_uuid();
  item_foreign uuid := gen_random_uuid();
  published_id uuid := gen_random_uuid();
  new_reserve_id uuid;
  free_reserve_id uuid := gen_random_uuid();
  changed integer;
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public'
    and indexname = 'publications_unique_occupied_slot_platform')
  then raise exception 'Occupied slot unique index is missing; apply the UI-02E.2A migration first'; end if;
  if exists (select 1 from pg_indexes where schemaname = 'public'
    and indexname = 'publications_unique_scheduled_slot_platform')
  then raise exception 'Old scheduled-only unique index still exists'; end if;

  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;

  insert into public.content_items (workspace_id, id, title, format) values
    (workspace_a, item_published, 'Опубликованный ролик', 'video'),
    (workspace_a, item_new, 'Новый ролик', 'video'),
    (workspace_a, item_other_date, 'Ролик на другую дату', 'video'),
    (workspace_a, item_other_platform, 'Ролик на другую площадку', 'video'),
    (workspace_a, item_free, 'Ролик для освобождённой позиции', 'video'),
    (workspace_a, item_outside_a, 'Выпуск вне шаблона A', 'video'),
    (workspace_a, item_outside_b, 'Выпуск вне шаблона B', 'video');

  insert into public.content_variants (workspace_id, item_id, platform_key) values
    (workspace_a, item_published, 'vk'),
    (workspace_a, item_new, 'vk'),
    (workspace_a, item_other_date, 'vk'),
    (workspace_a, item_other_platform, 'instagram'),
    (workspace_a, item_free, 'vk'),
    (workspace_a, item_outside_a, 'vk'),
    (workspace_a, item_outside_b, 'vk');

  insert into public.publications (workspace_id, id, item_id, platform_key, status)
  values (workspace_a, free_reserve_id, item_free, 'vk', 'reserve');

  -- A published release keeps its assignment and occupies the position.
  insert into public.publications (workspace_id, id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time, published_on, published_url)
  values (workspace_a, published_id, item_published, 'vk', 'published',
    '2026-12-07', 'mon-video', '19:00', '2026-12-07', 'https://example.org/published');
  if (select scheduled_on from public.publications where id = published_id) is distinct from date '2026-12-07'
    or (select schedule_slot from public.publications where id = published_id) is distinct from 'mon-video'
  then raise exception 'Publishing cleared the occupied position'; end if;

  -- The same platform cannot take the published position.
  insert into public.publications (workspace_id, item_id, platform_key, status)
    values (workspace_a, item_new, 'vk', 'reserve') returning id into new_reserve_id;
  begin
    update public.publications set status = 'scheduled', scheduled_on = '2026-12-07',
      schedule_slot = 'mon-video', scheduled_time = '19:00'
      where id = new_reserve_id;
    raise exception 'A published position accepted another release';
  exception when unique_violation then null;
  end;

  -- Another platform in the same slot and a different week are allowed.
  insert into public.publications (workspace_id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time)
  values (workspace_a, item_other_platform, 'instagram', 'scheduled',
    '2026-12-07', 'mon-video', '19:00');
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Different platform could not use the slot'; end if;

  insert into public.publications (workspace_id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time)
  values (workspace_a, item_other_date, 'vk', 'scheduled',
    '2026-12-14', 'mon-video', '19:00');
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Another week was treated as the same position'; end if;

  -- A scheduled release in its own position may be saved again.
  update public.publications set scheduled_time = '19:05', revision = 1
    where item_id = item_other_date and scheduled_on = '2026-12-14';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'A scheduled release conflicted with itself'; end if;

  -- A second scheduled release on the same position is rejected.
  begin
    update public.publications set status = 'scheduled', scheduled_on = '2026-12-14',
      schedule_slot = 'mon-video', scheduled_time = '19:00'
      where id = free_reserve_id;
    raise exception 'A scheduled position accepted another release';
  exception when unique_violation then null;
  end;

  -- Returning a scheduled release to reserve frees the position for another release.
  update public.publications set status = 'scheduled', scheduled_on = '2026-12-21',
    schedule_slot = 'mon-video', scheduled_time = '19:00'
    where id = new_reserve_id;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Free position could not be scheduled'; end if;

  update public.publications set status = 'reserve', scheduled_on = null,
    schedule_slot = null, scheduled_time = null
    where id = new_reserve_id;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Return to reserve did not free the position'; end if;

  update public.publications set status = 'scheduled', scheduled_on = '2026-12-21',
    schedule_slot = 'mon-video', scheduled_time = '19:00'
    where id = free_reserve_id;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Freed position was not reusable'; end if;

  -- scheduled → published keeps the same occupied position.
  update public.publications set status = 'published', published_on = '2026-12-21',
    published_url = 'https://example.org/free-published', revision = 1
    where id = free_reserve_id;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Scheduled release could not be published'; end if;
  if (select scheduled_on from public.publications where id = free_reserve_id) is distinct from date '2026-12-21'
    or (select schedule_slot from public.publications where id = free_reserve_id) is distinct from 'mon-video'
  then raise exception 'Publishing moved the occupied position'; end if;

  -- Releases outside the weekly template do not occupy a position.
  insert into public.publications (workspace_id, item_id, platform_key, status, scheduled_on)
  values (workspace_a, item_outside_a, 'vk', 'scheduled', '2026-12-08'),
    (workspace_a, item_outside_b, 'vk', 'scheduled', '2026-12-08');
  get diagnostics changed = row_count;
  if changed <> 2 then raise exception 'Releases outside the template were restricted'; end if;

  -- Another workspace may use the same logical position.
  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b) returning id into workspace_b;
  insert into public.content_items (workspace_id, id, title, format)
    values (workspace_b, item_foreign, 'Ролик другой рабочей области', 'video');
  insert into public.content_variants (workspace_id, item_id, platform_key)
    values (workspace_b, item_foreign, 'vk');
  insert into public.publications (workspace_id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time)
  values (workspace_b, item_foreign, 'vk', 'scheduled',
    '2026-12-07', 'mon-video', '19:00');
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Another workspace was blocked by the same position'; end if;
  if exists (select 1 from public.publications where workspace_id = workspace_a)
    then raise exception 'Another account can see occupied positions'; end if;
end;
$$;

rollback;

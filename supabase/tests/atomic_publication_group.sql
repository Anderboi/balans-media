-- UI-02E.2B.1A — atomic multi-platform scheduling.
-- Manual test: run with an administrator role on a database with both prior
-- migrations and 20261210150000_atomic_publication_group.sql applied.
-- The transaction is rolled back; no rows remain.
--
-- True concurrent races are checked separately in two psql sessions; see
-- docs/TESTING.md. This file verifies atomicity, rollback, authorization,
-- compatibility, published protection and structured errors.

begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  workspace_b uuid;
  item_a uuid := gen_random_uuid();
  item_b uuid := gen_random_uuid();
  item_c uuid := gen_random_uuid();
  item_d uuid := gen_random_uuid();
  item_e uuid := gen_random_uuid();
  pub_a_ig uuid := gen_random_uuid();
  pub_a_vk uuid := gen_random_uuid();
  pub_a_tt uuid := gen_random_uuid();
  pub_b_ig uuid := gen_random_uuid();
  pub_b_vk uuid := gen_random_uuid();
  pub_c_ig uuid := gen_random_uuid();
  pub_d_ig uuid := gen_random_uuid();
  pub_e_ig uuid := gen_random_uuid();
  target_date date := date_trunc('week', current_date)::date + 7;
  payload jsonb;
  result jsonb;
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'move_publication_group'
  ) then
    raise exception 'move_publication_group is missing; apply the UI-02E.2B.1A migration first';
  end if;
  if not has_function_privilege('authenticated', 'public.move_publication_group(jsonb)', 'execute') then
    raise exception 'authenticated cannot execute move_publication_group';
  end if;
  if has_function_privilege('anon', 'public.move_publication_group(jsonb)', 'execute') then
    raise exception 'anon can execute move_publication_group';
  end if;
  if not public.publication_method_matches('instagram', 'reels', 'video')
    or public.publication_method_matches('instagram', 'reels', 'article')
  then
    raise exception 'publication_method_matches is inconsistent';
  end if;

  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);

  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  update public.workspaces
     set schedule_revision = 3,
         schedule_template = jsonb_build_array(jsonb_build_object(
           'id', 'mon-video', 'day', 0, 'title', 'Видео', 'description', '', 'time', '19:00',
           'format', 'video',
           'platforms', jsonb_build_array('instagram', 'vk', 'tiktok'),
           'targets', jsonb_build_array(
             jsonb_build_object('platformKey', 'instagram', 'method', 'reels'),
             jsonb_build_object('platformKey', 'vk', 'method', 'clips'),
             jsonb_build_object('platformKey', 'tiktok', 'method', 'video')
           )
         ))
   where id = workspace_a;

  insert into public.content_items (workspace_id, id, title, format, source_url) values
    (workspace_a, item_a, 'Материал A', 'video', 'https://example.org/a'),
    (workspace_a, item_b, 'Материал B', 'video', 'https://example.org/b'),
    (workspace_a, item_c, 'Материал C', 'video', 'https://example.org/c'),
    (workspace_a, item_d, 'Материал D', 'video', 'https://example.org/d'),
    (workspace_a, item_e, 'Материал E', 'video', 'https://example.org/e');

  insert into public.content_variants (workspace_id, item_id, platform_key) values
    (workspace_a, item_a, 'instagram'), (workspace_a, item_a, 'vk'), (workspace_a, item_a, 'tiktok'),
    (workspace_a, item_b, 'instagram'), (workspace_a, item_b, 'vk'),
    (workspace_a, item_c, 'instagram'),
    (workspace_a, item_d, 'instagram'),
    (workspace_a, item_e, 'instagram');

  insert into public.publications (workspace_id, id, item_id, platform_key, status, publication_method) values
    (workspace_a, pub_a_ig, item_a, 'instagram', 'reserve', 'reels'),
    (workspace_a, pub_a_vk, item_a, 'vk', 'reserve', 'clips'),
    (workspace_a, pub_a_tt, item_a, 'tiktok', 'reserve', 'video'),
    (workspace_a, pub_b_ig, item_b, 'instagram', 'reserve', 'reels'),
    (workspace_a, pub_b_vk, item_b, 'vk', 'reserve', 'clips'),
    (workspace_a, pub_c_ig, item_c, 'instagram', 'reserve', 'reels');

  -- 1. Three reserve releases of one material are assigned atomically.
  payload := jsonb_build_object(
    'templateRevision', 3,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 0),
      jsonb_build_object('id', pub_a_vk, 'revision', 0),
      jsonb_build_object('id', pub_a_tt, 'revision', 0)
    )
  );
  result := public.move_publication_group(payload);
  if jsonb_array_length(result) <> 3 then raise exception 'Group result is incomplete'; end if;
  if (select count(*) from public.publications
      where item_id = item_a and status = 'scheduled' and scheduled_on = target_date
        and schedule_slot = 'mon-video' and scheduled_time = time '19:00' and revision = 1) <> 3
  then raise exception 'Group was not assigned atomically'; end if;

  -- 2. Group return to reserve clears the position and keeps methods.
  payload := jsonb_build_object(
    'templateRevision', null,
    'target', null,
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 1),
      jsonb_build_object('id', pub_a_vk, 'revision', 1),
      jsonb_build_object('id', pub_a_tt, 'revision', 1)
    )
  );
  perform public.move_publication_group(payload);
  if (select count(*) from public.publications
      where item_id = item_a and status = 'reserve' and scheduled_on is null
        and schedule_slot is null and scheduled_time is null and revision = 2
        and publication_method is not null) <> 3
  then raise exception 'Group return did not clear the position or lost methods'; end if;

  -- 3. A stale revision rolls the whole group back: the first update must not survive.
  payload := jsonb_build_object(
    'templateRevision', 3,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_b_ig, 'revision', 0),
      jsonb_build_object('id', pub_b_vk, 'revision', 99)
    )
  );
  begin
    perform public.move_publication_group(payload);
    raise exception 'Expected release_changed';
  exception when others then
    if sqlerrm <> 'release_changed' then raise; end if;
  end;
  if (select count(*) from public.publications
      where item_id = item_b and status = 'reserve' and revision = 0
        and scheduled_on is null and schedule_slot is null) <> 2
  then raise exception 'Stale revision left partial changes'; end if;

  -- 4. An occupied scheduled position is rejected without changing the group.
  insert into public.publications (workspace_id, id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time, publication_method)
  values (workspace_a, pub_d_ig, item_d, 'instagram', 'scheduled',
    target_date, 'mon-video', '19:00', 'reels');
  payload := jsonb_build_object(
    'templateRevision', 3,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(jsonb_build_object('id', pub_c_ig, 'revision', 0))
  );
  begin
    perform public.move_publication_group(payload);
    raise exception 'Expected position_occupied';
  exception when others then
    if sqlerrm <> 'position_occupied' then raise; end if;
  end;
  if (select status from public.publications where id = pub_c_ig) is distinct from 'reserve' then
    raise exception 'Occupied position changed the selected release';
  end if;

  -- 5. Different materials are rejected.
  payload := jsonb_build_object(
    'templateRevision', 3,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_tt, 'revision', 2),
      jsonb_build_object('id', pub_b_vk, 'revision', 0)
    )
  );
  begin
    perform public.move_publication_group(payload);
    raise exception 'Expected mixed_materials';
  exception when others then
    if sqlerrm <> 'mixed_materials' then raise; end if;
  end;

  -- 6. A published release cannot be moved.
  insert into public.publications (workspace_id, id, item_id, platform_key, status,
    published_on, published_url, publication_method)
  values (workspace_a, pub_e_ig, item_e, 'instagram', 'published',
    current_date, 'https://example.org/published', 'reels');
  payload := jsonb_build_object(
    'templateRevision', 3,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(jsonb_build_object('id', pub_e_ig, 'revision', 0))
  );
  begin
    perform public.move_publication_group(payload);
    raise exception 'Expected published';
  exception when others then
    if sqlerrm <> 'published' then raise; end if;
  end;

  -- 7. Stale template revision is rejected.
  payload := jsonb_build_object(
    'templateRevision', 2,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 2))
  );
  begin
    perform public.move_publication_group(payload);
    raise exception 'Expected template_changed';
  exception when others then
    if sqlerrm <> 'template_changed' then raise; end if;
  end;

  -- 8. Duplicate IDs are rejected.
  payload := jsonb_build_object(
    'templateRevision', 3,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 2),
      jsonb_build_object('id', pub_a_ig, 'revision', 2)
    )
  );
  begin
    perform public.move_publication_group(payload);
    raise exception 'Expected duplicate_ids';
  exception when others then
    if sqlerrm <> 'duplicate_ids' then raise; end if;
  end;

  -- 9. A release from another workspace is not found and is not disclosed.
  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b) returning id into workspace_b;
  payload := jsonb_build_object(
    'templateRevision', null,
    'target', null,
    'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 2))
  );
  begin
    perform public.move_publication_group(payload);
    raise exception 'Expected not_found for another workspace';
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
end;
$$;

rollback;

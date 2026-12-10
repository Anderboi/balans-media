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

-- Test-only trigger used by scenario 12. Created outside the DO block because
-- DDL inside PL/pgSQL is avoided; the whole transaction is rolled back.
reset role;
create sequence public.test_group_update_seq;
grant usage on sequence public.test_group_update_seq to authenticated;
create function public.test_inject_group_conflict()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  inject_setting text := current_setting('test.inject_group_conflict', true);
  inject_id uuid := nullif(inject_setting, '')::uuid;
begin
  if inject_setting is null or inject_setting = '' then
    return new;
  end if;
  if new.id = inject_id then
    insert into public.publications (
      workspace_id, id, item_id, platform_key, status,
      scheduled_on, schedule_slot, scheduled_time, publication_method
    ) values (
      new.workspace_id, gen_random_uuid(), '00000000-0000-4000-8000-000000000107',
      new.platform_key, 'scheduled', new.scheduled_on, new.schedule_slot,
      new.scheduled_time, new.publication_method
    );
  elsif new.status = 'scheduled' then
    perform nextval('public.test_group_update_seq');
  end if;
  return new;
end;
$fn$;
create trigger test_inject_group_conflict
  before update on public.publications
  for each row execute function public.test_inject_group_conflict();

-- UI-02E.2B.1C — standard template, empty template, validation, published and
-- update-time conflict. Runs in the same transaction; no rows remain.
do $$
declare
  owner_c uuid := gen_random_uuid();
  workspace_c uuid;
  item_a uuid := '00000000-0000-4000-8000-000000000101';
  item_b uuid := '00000000-0000-4000-8000-000000000102';
  item_c uuid := '00000000-0000-4000-8000-000000000103';
  item_d uuid := '00000000-0000-4000-8000-000000000104';
  item_e uuid := '00000000-0000-4000-8000-000000000105';
  item_f uuid := '00000000-0000-4000-8000-000000000106';
  item_g uuid := '00000000-0000-4000-8000-000000000107';
  pub_a_ig uuid := '00000000-0000-4000-8000-000000000201';
  pub_a_vk uuid := '00000000-0000-4000-8000-000000000202';
  pub_b_ig uuid := '00000000-0000-4000-8000-000000000203';
  pub_b_vk uuid := '00000000-0000-4000-8000-000000000204';
  pub_c_ig uuid := '00000000-0000-4000-8000-000000000205';
  pub_d_ig uuid := '00000000-0000-4000-8000-000000000206';
  pub_e_ig uuid := '00000000-0000-4000-8000-000000000207';
  pub_f_ig uuid := '00000000-0000-4000-8000-000000000208';
  target_date date := date_trunc('week', current_date)::date + 7;
  other_date date := date_trunc('week', current_date)::date + 14;
  payload jsonb;
  result jsonb;
  error_detail text;
  first_update_called boolean;
begin
  reset role;
  insert into auth.users (id) values (owner_c);
  insert into public.workspaces (owner_id) values (owner_c) returning id into workspace_c;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_c::text, true);

  insert into public.content_items (workspace_id, id, title, format, source_url) values
    (workspace_c, item_a, 'Default A', 'video', 'https://example.org/da'),
    (workspace_c, item_b, 'Default B', 'video', 'https://example.org/db'),
    (workspace_c, item_c, 'Default C', 'video', 'https://example.org/dc'),
    (workspace_c, item_d, 'Default D', 'video', 'https://example.org/dd'),
    (workspace_c, item_e, 'Default E', 'video', 'https://example.org/de'),
    (workspace_c, item_f, 'Default F', 'video', 'https://example.org/df'),
    (workspace_c, item_g, 'Default G', 'video', 'https://example.org/dg');

  insert into public.content_variants (workspace_id, item_id, platform_key) values
    (workspace_c, item_a, 'instagram'), (workspace_c, item_a, 'vk'),
    (workspace_c, item_b, 'instagram'), (workspace_c, item_b, 'vk'),
    (workspace_c, item_c, 'instagram'),
    (workspace_c, item_d, 'instagram'),
    (workspace_c, item_e, 'instagram'),
    (workspace_c, item_f, 'instagram'),
    (workspace_c, item_g, 'instagram'), (workspace_c, item_g, 'vk');

  insert into public.publications (workspace_id, id, item_id, platform_key, status, publication_method) values
    (workspace_c, pub_a_ig, item_a, 'instagram', 'reserve', 'reels'),
    (workspace_c, pub_a_vk, item_a, 'vk', 'reserve', 'clips'),
    (workspace_c, pub_b_ig, item_b, 'instagram', 'reserve', 'reels'),
    (workspace_c, pub_b_vk, item_b, 'vk', 'reserve', 'clips'),
    (workspace_c, pub_c_ig, item_c, 'instagram', 'reserve', 'reels'),
    (workspace_c, pub_d_ig, item_d, 'instagram', 'reserve', 'reels'),
    (workspace_c, pub_f_ig, item_f, 'instagram', 'reserve', 'carousel');

  -- 1. NULL means the standard template; [] is intentionally empty.
  if (select schedule_template from public.workspaces where id = workspace_c) is not null then
    raise exception 'Expected NULL schedule_template for the standard-template workspace';
  end if;
  if jsonb_array_length(public.default_schedule_template()) <> 14
    or (public.default_schedule_template() -> 0 ->> 'id') <> 'mon-video'
    or (public.default_schedule_template() -> 0 -> 'platforms') <> '["instagram", "vk"]'::jsonb
  then
    raise exception 'default_schedule_template differs from the expected standard template';
  end if;
  if not public.schedule_template_is_valid(public.default_schedule_template())
    or public.schedule_template_is_valid(null::jsonb)
    or public.schedule_template_is_valid('{}'::jsonb)
    or not public.schedule_template_is_valid('[]'::jsonb)
  then
    raise exception 'schedule_template_is_valid is inconsistent';
  end if;

  -- 2. The standard mon-video slot accepts a two-platform group.
  payload := jsonb_build_object(
    'templateRevision', 0,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 0),
      jsonb_build_object('id', pub_a_vk, 'revision', 0)
    )
  );
  result := public.move_publication_group(payload);
  if jsonb_array_length(result) <> 2 then raise exception 'Default group result is incomplete'; end if;
  if (select count(*) from public.publications
      where item_id = item_a and status = 'scheduled' and scheduled_on = target_date
        and schedule_slot = 'mon-video' and scheduled_time = time '19:00' and revision = 1) <> 2
  then raise exception 'The standard mon-video slot was not used'; end if;

  -- 5. templateRevision is still checked against the standard template.
  begin
    payload := jsonb_build_object(
      'templateRevision', 1,
      'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 1))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected template_changed for the standard template';
  exception when others then
    if sqlerrm <> 'template_changed' then raise; end if;
  end;
  if (select status from public.publications where id = pub_a_ig) is distinct from 'scheduled' then
    raise exception 'template_changed changed the selected release';
  end if;

  payload := jsonb_build_object(
    'templateRevision', null,
    'target', null,
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 1),
      jsonb_build_object('id', pub_a_vk, 'revision', 1)
    )
  );
  perform public.move_publication_group(payload);

  -- 3. An explicitly empty template is not replaced by the standard one.
  update public.workspaces
     set schedule_template = '[]'::jsonb, schedule_revision = 1
   where id = workspace_c;
  if (select schedule_template from public.workspaces where id = workspace_c) <> '[]'::jsonb then
    raise exception 'The empty template was not stored as an empty array';
  end if;
  begin
    payload := jsonb_build_object(
      'templateRevision', 1,
      'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 2))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected slot_incompatible for the empty template';
  exception when others then
    if sqlerrm <> 'slot_incompatible' then raise; end if;
  end;
  if (select status from public.publications where id = pub_a_ig) is distinct from 'reserve' then
    raise exception 'The empty template changed the selected release';
  end if;

  -- 4. A saved custom template has priority.
  update public.workspaces
     set schedule_template = jsonb_build_array(jsonb_build_object(
           'id', 'mon-video', 'day', 0, 'title', 'Кастомный ролик', 'description', '',
           'time', '20:00', 'format', 'video',
           'platforms', jsonb_build_array('instagram', 'vk')
         )),
         schedule_revision = 2
   where id = workspace_c;
  payload := jsonb_build_object(
    'templateRevision', 2,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 2),
      jsonb_build_object('id', pub_a_vk, 'revision', 2)
    )
  );
  perform public.move_publication_group(payload);
  if (select count(*) from public.publications
      where item_id = item_a and status = 'scheduled' and scheduled_time = time '20:00'
        and revision = 3) <> 2
  then raise exception 'The saved custom template did not take priority'; end if;

  payload := jsonb_build_object(
    'templateRevision', null,
    'target', null,
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 3),
      jsonb_build_object('id', pub_a_vk, 'revision', 3)
    )
  );
  perform public.move_publication_group(payload);

  -- Malformed stored JSON falls back to the standard template.
  update public.workspaces
     set schedule_template = '{"bad": true}'::jsonb, schedule_revision = 3
   where id = workspace_c;
  if public.schedule_template_is_valid((select schedule_template from public.workspaces where id = workspace_c)) then
    raise exception 'A malformed object was accepted as a valid template';
  end if;
  payload := jsonb_build_object(
    'templateRevision', 3,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 4),
      jsonb_build_object('id', pub_a_vk, 'revision', 4)
    )
  );
  perform public.move_publication_group(payload);
  if (select count(*) from public.publications
      where item_id = item_a and status = 'scheduled' and scheduled_time = time '19:00'
        and revision = 5) <> 2
  then raise exception 'Malformed JSON did not fall back to the standard template'; end if;

  payload := jsonb_build_object(
    'templateRevision', null,
    'target', null,
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 5),
      jsonb_build_object('id', pub_a_vk, 'revision', 5)
    )
  );
  perform public.move_publication_group(payload);

  update public.workspaces
     set schedule_template = '[{"id":"bad"}]'::jsonb, schedule_revision = 4
   where id = workspace_c;
  if public.schedule_template_is_valid((select schedule_template from public.workspaces where id = workspace_c)) then
    raise exception 'A malformed array was accepted as a valid template';
  end if;
  payload := jsonb_build_object(
    'templateRevision', 4,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 6),
      jsonb_build_object('id', pub_a_vk, 'revision', 6)
    )
  );
  perform public.move_publication_group(payload);
  if (select count(*) from public.publications
      where item_id = item_a and status = 'scheduled' and scheduled_time = time '19:00'
        and revision = 7) <> 2
  then raise exception 'A malformed array did not fall back to the standard template'; end if;

  payload := jsonb_build_object(
    'templateRevision', null,
    'target', null,
    'publications', jsonb_build_array(
      jsonb_build_object('id', pub_a_ig, 'revision', 7),
      jsonb_build_object('id', pub_a_vk, 'revision', 7)
    )
  );
  perform public.move_publication_group(payload);
  update public.workspaces set schedule_template = null, schedule_revision = 0 where id = workspace_c;

  -- 6. Invalid calendar dates are structured invalid_request, not 22008.
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'target', jsonb_build_object('date', '2026-02-31', 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 8))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected invalid_request for 2026-02-31';
  exception when others then
    if sqlerrm <> 'invalid_request' then raise; end if;
  end;
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'target', jsonb_build_object('date', '0000-01-01', 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 8))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected invalid_request for 0000-01-01';
  exception when others then
    if sqlerrm <> 'invalid_request' then raise; end if;
  end;

  -- 7. Revision overflow is structured invalid_request, not 22003.
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(
        jsonb_build_object('id', pub_a_ig, 'revision', 999999999999999999999999999999::numeric)
      )
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected invalid_request for a huge revision';
  exception when others then
    if sqlerrm <> 'invalid_request' then raise; end if;
  end;

  -- 8. templateRevision overflow is structured invalid_request.
  begin
    payload := jsonb_build_object(
      'templateRevision', 999999999999999999999999999999::numeric,
      'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 8))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected invalid_request for a huge templateRevision';
  exception when others then
    if sqlerrm <> 'invalid_request' then raise; end if;
  end;

  -- Missing target and missing templateRevision are not a return to reserve.
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 8))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected invalid_request for a missing target';
  exception when others then
    if sqlerrm <> 'invalid_request' then raise; end if;
  end;
  if (select status from public.publications where id = pub_a_ig) is distinct from 'reserve' then
    raise exception 'A missing target returned the release to a different state';
  end if;

  -- 9. Explicit target = null still returns scheduled releases to reserve.
  payload := jsonb_build_object(
    'templateRevision', 0,
    'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
    'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 8))
  );
  perform public.move_publication_group(payload);
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 9))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected invalid_request for a missing target while scheduled';
  exception when others then
    if sqlerrm <> 'invalid_request' then raise; end if;
  end;
  if (select status from public.publications where id = pub_a_ig) is distinct from 'scheduled' then
    raise exception 'A missing target returned the scheduled release to reserve';
  end if;
  begin
    payload := jsonb_build_object(
      'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 9))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected invalid_request for a missing templateRevision';
  exception when others then
    if sqlerrm <> 'invalid_request' then raise; end if;
  end;
  payload := jsonb_build_object(
    'templateRevision', null,
    'target', null,
    'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 9))
  );
  perform public.move_publication_group(payload);

  -- 10. A publication method incompatible with the material format is rejected.
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_f_ig, 'revision', 0))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected slot_incompatible for an incompatible method';
  exception when others then
    if sqlerrm <> 'slot_incompatible' then raise; end if;
  end;

  -- 11. Published occupies its position and reports the conflicting platform.
  insert into public.publications (workspace_id, id, item_id, platform_key, status,
    scheduled_on, schedule_slot, scheduled_time, published_on, published_url, publication_method)
  values (workspace_c, pub_e_ig, item_e, 'instagram', 'published',
    target_date, 'mon-video', '19:00', current_date, 'https://example.org/published', 'reels');
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'target', jsonb_build_object('date', target_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(jsonb_build_object('id', pub_a_ig, 'revision', 10))
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected position_occupied for a published occupant';
  exception when others then
    if sqlerrm <> 'position_occupied' then raise; end if;
    get stacked diagnostics error_detail = pg_exception_detail;
  end;
  if (error_detail::jsonb ->> 'platformKey') is distinct from 'instagram' then
    raise exception 'position_occupied did not report the conflicting platform: %', error_detail;
  end if;

  -- 12. The first UPDATE really executes; a later UPDATE conflicts and the
  -- whole group rolls back. The sequence increment survives the rollback and
  -- proves the first update path ran.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_c::text, true);
  perform set_config('test.inject_group_conflict', pub_b_vk::text, true);
  begin
    payload := jsonb_build_object(
      'templateRevision', 0,
      'target', jsonb_build_object('date', other_date, 'slot', 'mon-video'),
      'publications', jsonb_build_array(
        jsonb_build_object('id', pub_b_ig, 'revision', 0),
        jsonb_build_object('id', pub_b_vk, 'revision', 0)
      )
    );
    perform public.move_publication_group(payload);
    raise exception 'Expected position_occupied during the actual UPDATE';
  exception when others then
    if sqlerrm <> 'position_occupied' then raise; end if;
    get stacked diagnostics error_detail = pg_exception_detail;
  end;
  reset role;
  select is_called into first_update_called from public.test_group_update_seq;
  if first_update_called is not true then
    raise exception 'The first group update did not execute before the conflict';
  end if;
  if (error_detail::jsonb ->> 'platformKey') is distinct from 'vk' then
    raise exception 'The update-time conflict did not report vk: %', error_detail;
  end if;
  if (select count(*) from public.publications
      where item_id = item_b and status = 'reserve' and revision = 0
        and scheduled_on is null and schedule_slot is null) <> 2
  then raise exception 'The update-time conflict left partial changes'; end if;
  if exists (
    select 1 from public.publications
    where workspace_id = workspace_c and item_id = item_g
      and scheduled_on = other_date and schedule_slot = 'mon-video' and platform_key = 'vk'
  ) then raise exception 'The injected occupant survived the rollback'; end if;

  perform set_config('test.inject_group_conflict', '', false);
end;
$$;

drop trigger if exists test_inject_group_conflict on public.publications;
drop function if exists public.test_inject_group_conflict();
drop sequence if exists public.test_group_update_seq;

rollback;
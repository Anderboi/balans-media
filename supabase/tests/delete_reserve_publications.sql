-- Run as a database administrator. Test rows are rolled back.
begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  material_id uuid := gen_random_uuid();
  reserve_id uuid := gen_random_uuid();
  planned_id uuid := gen_random_uuid();
  published_id uuid := gen_random_uuid();
  row_total integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.content_items (workspace_id, id, title, format)
  values (workspace_a, material_id, 'Проверка резерва', 'post');
  insert into public.content_variants (workspace_id, item_id, platform_key, text_body)
  values (workspace_a, material_id, 'vk', 'Текст версии'),
    (workspace_a, material_id, 'telegram', ''), (workspace_a, material_id, 'threads', '');
  insert into public.publications (workspace_id, id, item_id, platform_key, status, scheduled_on, published_on, published_url)
  values (workspace_a, reserve_id, material_id, 'vk', 'reserve', null, null, null),
    (workspace_a, planned_id, material_id, 'telegram', 'scheduled', '2099-12-01', null, null),
    (workspace_a, published_id, material_id, 'threads', 'published', null, '2026-12-04', 'https://example.org/post');

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  delete from public.publications where workspace_id = workspace_a;
  get diagnostics row_total = row_count;
  if row_total <> 0 then raise exception 'Another owner removed reserve entries'; end if;

  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  delete from public.publications where workspace_id = workspace_a and id in (planned_id, published_id);
  get diagnostics row_total = row_count;
  if row_total <> 0 then raise exception 'A planned or published entry was removed'; end if;

  delete from public.publications where workspace_id = workspace_a and id = reserve_id and revision = 0;
  get diagnostics row_total = row_count;
  if row_total <> 1 then raise exception 'The owner could not remove the reserve entry'; end if;
  if not exists (select 1 from public.content_items where id = material_id)
     or not exists (select 1 from public.content_variants where item_id = material_id
       and platform_key = 'vk' and text_body = 'Текст версии') then
    raise exception 'Removing the entry removed its material or variant';
  end if;
  if has_table_privilege('anon', 'public.publications', 'delete') then
    raise exception 'Anonymous role can delete publications';
  end if;
end;
$$;

rollback;

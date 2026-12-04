-- Run as a database administrator. Test rows are rolled back.
begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  item uuid := gen_random_uuid();
  sibling uuid := gen_random_uuid();
  pack uuid := gen_random_uuid();
  rows_deleted integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.content_packages (workspace_id, id, title) values (workspace_a, pack, 'Пакет');
  insert into public.content_items (workspace_id, id, title, format, package_id)
  values (workspace_a, item, 'Удаляемый материал', 'post', pack), (workspace_a, sibling, 'Соседний материал', 'post', pack);
  insert into public.content_variants (workspace_id, item_id, platform_key)
  values (workspace_a, item, 'vk'), (workspace_a, item, 'threads');
  insert into public.publications (workspace_id, item_id, platform_key, status, published_on, published_url)
  values (workspace_a, item, 'vk', 'reserve', null, null),
    (workspace_a, item, 'threads', 'published', '2026-12-04', 'https://example.org/post');

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  delete from public.content_items where workspace_id = workspace_a and id = item;
  get diagnostics rows_deleted = row_count;
  if rows_deleted <> 0 then raise exception 'Another user deleted the material'; end if;

  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  delete from public.content_items where workspace_id = workspace_a and id = item and revision = 0;
  get diagnostics rows_deleted = row_count;
  if rows_deleted <> 1
     or exists (select 1 from public.content_variants where item_id = item)
     or exists (select 1 from public.publications where item_id = item) then
    raise exception 'Deletion did not remove the material and its dependent records';
  end if;
  if not exists (select 1 from public.content_items where id = sibling)
     or not exists (select 1 from public.content_packages where id = pack) then
    raise exception 'Deletion affected the package or sibling material';
  end if;
  if has_table_privilege('anon', 'public.content_items', 'delete') then
    raise exception 'Anonymous role can delete materials';
  end if;
end;
$$;

rollback;

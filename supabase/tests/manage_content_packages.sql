-- Run as a database administrator. Test rows are rolled back.
begin;
do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  pack uuid := gen_random_uuid();
  material uuid := gen_random_uuid();
  changed integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.content_packages (workspace_id, id, title, folder_name)
  values (workspace_a, pack, 'Исходное название', 'test-folder');
  insert into public.content_items (workspace_id, id, title, format, package_id)
  values (workspace_a, material, 'Материал пакета', 'post', pack);
  insert into public.content_variants (workspace_id, item_id, platform_key)
  values (workspace_a, material, 'vk');
  insert into public.publications (workspace_id, item_id, platform_key, status)
  values (workspace_a, material, 'vk', 'reserve');

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  update public.content_packages set title = 'Чужая правка' where workspace_id = workspace_a and id = pack;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Another owner renamed the package'; end if;
  delete from public.content_packages where workspace_id = workspace_a and id = pack;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Another owner deleted the package'; end if;

  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  update public.content_packages set title = 'Новое название'
  where workspace_id = workspace_a and id = pack and title = 'Исходное название';
  if not exists (select 1 from public.content_packages where id = pack
    and title = 'Новое название' and folder_name = 'test-folder') then
    raise exception 'Renaming changed the working folder or failed';
  end if;
  delete from public.content_packages where workspace_id = workspace_a and id = pack and title = 'Новое название';
  get diagnostics changed = row_count;
  if changed <> 1
     or not exists (select 1 from public.content_items where workspace_id = workspace_a and id = material and package_id is null)
     or not exists (select 1 from public.publications where workspace_id = workspace_a and item_id = material and status = 'reserve') then
    raise exception 'Deletion failed to detach the material or affected its publication';
  end if;
end;
$$;
rollback;

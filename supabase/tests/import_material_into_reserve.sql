-- Run as a database administrator. The temporary identities and rows are rolled back.
begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  material_id uuid := gen_random_uuid();
  carousel_id uuid := gen_random_uuid();
  failed_id uuid := gen_random_uuid();
  item jsonb;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;

  item := jsonb_build_object(
    'workspace_id', workspace_a, 'id', material_id, 'title', 'Статья с Диска',
    'status', 'ready', 'format', 'article', 'document', jsonb_build_object('type', 'doc'),
    'source_url', 'https://docs.google.com/document/d/Test-1/edit', 'text_body', ''
  );
  perform public.import_material_into_reserve(item, array['dzen']);
  perform public.import_material_into_reserve(item, array['dzen']);
  if (select count(*) from public.publications where item_id = material_id and status = 'reserve') <> 1
     or not exists (select 1 from public.content_items where id = material_id and source_url = item ->> 'source_url') then
    raise exception 'Article import did not save exactly one reserve publication and its source';
  end if;

  perform public.import_material_into_reserve(item || jsonb_build_object(
    'id', carousel_id, 'format', 'carousel', 'document', null,
    'source_url', 'https://drive.google.com/drive/folders/Folder-1'
  ), array['vk', 'instagram']);
  if (select count(*) from public.publications where item_id = carousel_id and status = 'reserve') <> 2 then
    raise exception 'Carousel import did not create one reserve publication per platform';
  end if;

  begin
    perform public.import_material_into_reserve(item || jsonb_build_object('id', failed_id),
      array['dzen', 'unknown_platform_test']);
    raise exception 'Unknown platform was accepted';
  exception when foreign_key_violation then null;
  end;
  if exists (select 1 from public.content_items where id = failed_id) then
    raise exception 'Import left a material after platform validation failed';
  end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  if exists (select 1 from public.publications where workspace_id = workspace_a) then
    raise exception 'Another user can read the reserve';
  end if;
  begin
    perform public.import_material_into_reserve(item || jsonb_build_object('id', failed_id), array['dzen']);
    raise exception 'Another user inserted into a private workspace';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('anon', 'public.import_material_into_reserve(jsonb,text[])', 'execute') then
    raise exception 'Anonymous role can call the import function';
  end if;
end;
$$;

rollback;

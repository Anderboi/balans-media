begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  workspace_b uuid;
  topic uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  local_folder text := 'свет--' || replace(topic::text, '-', '');
  relative_path text := 'pakety/' || local_folder || '/carousels/01.png';
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;

  insert into public.content_packages (workspace_id, id, title, folder_name)
    values (workspace_a, topic, 'Edit title independent of folder', local_folder);
  begin
    insert into public.content_packages (workspace_id, title, folder_name)
      values (workspace_a, 'Wrong path', '../outside');
    raise exception 'A directory traversal name was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.content_packages (workspace_id, title, folder_name)
      values (workspace_a, 'Same folder', upper(local_folder));
    raise exception 'A duplicate folder name was accepted';
  exception when unique_violation then null;
  end;

  insert into public.content_items (workspace_id, id, title, format, package_id, document)
    values (workspace_a, item, 'Linked carousel', 'carousel', topic,
      jsonb_build_object('type','carousel','slides',jsonb_build_array(
        jsonb_build_object('id', uuid 'abf842e5-b835-44a7-b3d1-c146e2b37b30', 'fileName','01.png','relativePath',relative_path)
      )));
  if (select document #>> '{slides,0,relativePath}' from public.content_items where id = item) is distinct from relative_path then
    raise exception 'Relative path was lost';
  end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b) returning id into workspace_b;
  insert into public.content_packages (workspace_id, title, folder_name)
    values (workspace_b, 'Same directory name in another workspace', local_folder);
  if exists (select 1 from public.content_packages where id = topic)
    or exists (select 1 from public.content_items where id = item) then
    raise exception 'Folder or link leaked to another workspace';
  end if;
end;
$$;

rollback;

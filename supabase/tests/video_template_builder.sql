begin;
do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace uuid;
  template uuid := gen_random_uuid();
  video uuid := gen_random_uuid();
  affected int;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace;
  insert into public.video_templates (workspace_id, id, title, definition)
    values (workspace, template, 'Тест', '{"schemaVersion":1,"scenes":[]}');
  insert into public.motion_component_approvals (workspace_id, component_key, status)
    values (workspace, 'layout:F01:v1', 'Approved');
  insert into public.content_items (workspace_id, id, title, format, video_montage)
    values (workspace, video, 'Тестовое видео', 'video', '{"project":{"sceneProject":{"version":1}}}');
  update public.video_templates set version = 2, title = 'Новая версия'
    where workspace_id = workspace and id = template;
  if (select video_montage #>> '{project,sceneProject,version}' from public.content_items where id = video) <> '1' then
    raise exception 'Изменение шаблона переписало видеопроект';
  end if;
  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  if exists (select 1 from public.video_templates where id = template)
    or exists (select 1 from public.motion_component_approvals where workspace_id = workspace) then
    raise exception 'Чужая рабочая область видна';
  end if;
  update public.video_templates set title = 'Чужая правка' where id = template;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Чужая рабочая область изменена'; end if;
  begin
    insert into public.motion_component_approvals (workspace_id, component_key, status)
      values (workspace, 'motion:static:v1', 'Approved');
    raise exception 'Чужое согласование разрешено';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;

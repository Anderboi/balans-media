begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  workspace_b uuid;
  source_idea uuid := gen_random_uuid();
  topic uuid := gen_random_uuid();
  material_id uuid := gen_random_uuid();
  affected integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.ideas (workspace_id, id, title, note) values (workspace_a, source_idea, 'Тема', 'Заметка');
  insert into public.content_packages (workspace_id, id, idea_id, title) values (workspace_a, topic, source_idea, 'Пакет');
  insert into public.content_items (workspace_id, id, package_id, idea_id, title, format, document)
    values (workspace_a, material_id, topic, source_idea, 'Статья', 'article', '{"type":"doc"}');
  insert into public.content_variants (workspace_id, item_id, platform_key, text_body, hashtags)
    values (workspace_a, material_id, 'telegram', 'Версия', '#тема');

  update public.content_items set status = 'ready', revision = 1 where id = material_id and revision = 0;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Owner did not save material'; end if;
  update public.content_items set title = 'Устаревший черновик' where id = material_id and revision = 0;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'A stale revision was accepted'; end if;
  update public.content_variants set text_body = 'Уточнённая версия', revision = 1
    where item_id = material_id and platform_key = 'telegram' and revision = 0;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Owner did not save platform version'; end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b) returning id into workspace_b;
  if exists (select 1 from public.content_packages where id = topic)
    or exists (select 1 from public.content_items where id = material_id)
    or exists (select 1 from public.content_variants where item_id = material_id)
    then raise exception 'Second user can read private Studio data'; end if;

  update public.content_variants set text_body = 'Чужая запись' where item_id = material_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Second user can update a platform version'; end if;

  begin
    insert into public.content_variants (workspace_id, item_id, platform_key, text_body)
      values (workspace_a, material_id, 'vk', 'Чужая запись');
    raise exception 'Second user can write into another workspace';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.content_items (workspace_id, package_id, title, format)
      values (workspace_b, topic, 'Чужой пакет', 'post');
    raise exception 'Second user can link another workspace package';
  exception when foreign_key_violation then null;
  end;
end;
$$;

rollback;

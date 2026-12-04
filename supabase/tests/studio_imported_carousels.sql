begin;

do $$
declare
  editor uuid := gen_random_uuid();
  other_editor uuid := gen_random_uuid();
  workspace uuid;
  article_id uuid := gen_random_uuid();
  post_id uuid := gen_random_uuid();
  carousel_id uuid := gen_random_uuid();
  first_slide uuid := gen_random_uuid();
  second_slide uuid := gen_random_uuid();
  original_slides jsonb := jsonb_build_array(
    jsonb_build_object('id', first_slide, 'fileName', '01.png'),
    jsonb_build_object('id', second_slide, 'fileName', '02.jpg')
  );
  affected integer;
begin
  insert into auth.users (id) values (editor), (other_editor);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', editor::text, true);
  insert into public.workspaces (owner_id) values (editor) returning id into workspace;

  insert into public.content_items (workspace_id, id, title, format, status, document)
    values (workspace, article_id, 'Статья', 'article', 'ready', '{"type":"doc"}');
  insert into public.content_items (workspace_id, id, title, format, status, text_body)
    values (workspace, post_id, 'Пост', 'post', 'ready', 'Текст для площадки');
  insert into public.content_items (workspace_id, id, title, format, status, document)
    values (workspace, carousel_id, 'Карусель', 'carousel', 'ready',
      jsonb_build_object('type', 'carousel', 'slides', original_slides));
  insert into public.content_items (workspace_id, id, title, format, status, document)
    values (workspace, carousel_id, 'Повторная попытка', 'carousel', 'ready',
      jsonb_build_object('type', 'carousel', 'slides', original_slides)) on conflict (workspace_id, id) do nothing;
  if (select count(*) from public.content_items) <> 3 then raise exception 'Import produced duplicate material'; end if;

  update public.content_items
    set document = jsonb_build_object('type', 'carousel', 'slides', jsonb_build_array(original_slides -> 1, original_slides -> 0)),
      revision = 1
    where id = carousel_id and revision = 0;
  if (select document #>> '{slides,0,id}' from public.content_items where id = carousel_id) <> second_slide::text
    then raise exception 'Slide ordering was lost'; end if;

  begin
    insert into public.content_items (workspace_id, title, format, document)
      values (workspace, 'Пустая карусель', 'carousel', '{"type":"carousel","slides":[]}');
    raise exception 'Empty carousel was accepted';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub', other_editor::text, true);
  if exists (select 1 from public.content_items where id in (article_id, post_id, carousel_id))
    then raise exception 'Second user can read imported materials'; end if;
  update public.content_items set title = 'Чужая карусель' where id = carousel_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Second user can change carousel metadata'; end if;
end;
$$;

rollback;

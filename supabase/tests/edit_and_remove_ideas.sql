-- Run as a database administrator. Temporary rows are rolled back.
begin;
do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  idea uuid := gen_random_uuid();
  material uuid := gen_random_uuid();
  pack uuid := gen_random_uuid();
  touched integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.ideas (workspace_id, id, title, note) values (workspace_a, idea, 'Идея', 'Заметка');
  insert into public.content_packages (workspace_id, id, title, idea_id) values (workspace_a, pack, 'Пакет', idea);
  insert into public.content_items (workspace_id, id, title, format, idea_id)
  values (workspace_a, material, 'Материал', 'post', idea);

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  update public.ideas set title = 'Чужая правка' where workspace_id = workspace_a and id = idea;
  get diagnostics touched = row_count;
  if touched <> 0 then raise exception 'Another owner changed the idea'; end if;

  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  update public.ideas set title = 'Правка', note = 'Новый текст', revision = 1
  where workspace_id = workspace_a and id = idea and revision = 0 and deleted_at is null;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'The active idea could not be edited'; end if;

  update public.ideas set title = 'Удалённая идея', note = '', deleted_at = now(), revision = 2
  where workspace_id = workspace_a and id = idea and revision = 1 and deleted_at is null;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'The active idea could not be removed'; end if;

  insert into public.ideas (workspace_id, id, title, note) values (workspace_a, idea, 'Старая копия', 'Заметка')
  on conflict (workspace_id, id) do nothing;
  if not exists (select 1 from public.ideas where id = idea and deleted_at is not null and note = '')
     or not exists (select 1 from public.content_items where id = material)
     or not exists (select 1 from public.content_packages where id = pack) then
    raise exception 'Removing the idea affected its content or importing revived the idea';
  end if;
end;
$$;
rollback;

begin;
do $$
declare
  owner_a uuid := gen_random_uuid();
  workspace_a uuid;
  material uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (owner_a);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.content_items (workspace_id,id,title,format,status,source_url)
    values (workspace_a,material,'Видео','video','ready','D:\Видео\Ролик 01.mp4');
  if not exists (select from public.content_items where id=material and source_url='D:\Видео\Ролик 01.mp4')
    then raise exception 'Path not saved'; end if;
  update public.content_items set source_url='https://example.org/video' where id=material;
  update public.content_items set source_url='E:/Новый файл.mp4' where id=material;
  if not found then raise exception 'Path update failed'; end if;
  begin
    update public.content_items set source_url='D:/../x' where id=material;
    raise exception 'Invalid path accepted';
  exception when check_violation then null;
  end;
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  if exists (select from public.content_items where id=material)
    then raise exception 'Path visible outside workspace'; end if;
end;
$$;
rollback;

begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  idea uuid := gen_random_uuid();
  media uuid := gen_random_uuid();
  ws uuid;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.workspaces(owner_id) values(a) returning id into ws;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.ideas(workspace_id,id,title,note) values(ws,idea,'Свет','#Дом');
  update public.ideas set favorite=true,media_ids=array[media],revision=1 where id=idea and revision=0;
  if not exists (select from public.ideas where id=idea and favorite and media_ids=array[media] and note='#Дом') then
    raise exception 'idea update failed';
  end if;
  begin
    update public.ideas set media_ids=array_fill(media,array[9]) where id=idea;
    raise exception 'limit ignored';
  exception when check_violation then null;
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  if exists(select from public.ideas where id=idea) then raise exception 'read leak'; end if;
  update public.ideas set favorite=false where id=idea;
  if found then raise exception 'foreign update'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  update public.ideas set title='Удалённая идея',note='',deleted_at=now(),favorite=false,media_ids='{}',revision=2
    where id=idea and revision=1;
  if not found then raise exception 'delete failed'; end if;
  update public.ideas set favorite=true where id=idea;
  if found then raise exception 'deleted idea updated'; end if;
end $$;
rollback;

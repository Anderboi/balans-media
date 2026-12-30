begin;
do $$
declare
  author uuid := gen_random_uuid();
  ws uuid;
  item uuid := gen_random_uuid();
  target uuid := gen_random_uuid();
  day date := current_date - 1;
begin
  insert into auth.users (id) values (author);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', author::text, true);
  insert into public.workspaces (owner_id) values (author) returning id into ws;
  insert into public.content_items (workspace_id,id,title,format,status)
    values (ws,item,'Отложенный выпуск','video','ready');
  insert into public.content_variants (workspace_id,item_id,platform_key,text_body)
    select ws,item,k,'' from unnest(array['instagram','vk']) k;
  insert into public.publications(workspace_id,id,item_id,platform_key,status,scheduled_on,
    schedule_slot,scheduled_time,publication_method,platform_deferred)
    values(ws,target,item,'instagram','scheduled',day,'mon-video','19:00','reels',true);
  insert into public.publications(workspace_id,item_id,platform_key,status,scheduled_on,publication_method)
    values(ws,item,'vk','scheduled',day,'clips');
  if (select count(*) from public.publications where item_id=item and platform_deferred) <> 1
    then raise exception 'Other release affected'; end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  update public.publications set platform_deferred=false where id=target;
  if found then raise exception 'Cross-workspace write'; end if;
  perform set_config('request.jwt.claim.sub',author::text,true);
  update public.publications set is_pinned=true where id=target;
  if not exists(select 1 from public.publications where id=target and platform_deferred and is_pinned)
    then raise exception 'Pin changed platform queue'; end if;
  update public.publications set scheduled_time='20:00' where id=target;
  if exists(select 1 from public.publications where id=target and platform_deferred)
    then raise exception 'Stale queue flag after moving time'; end if;
  update public.publications set platform_deferred=true where id=target;
  update public.publications set scheduled_on=day+1 where id=target;
  if exists(select 1 from public.publications where id=target and platform_deferred)
    then raise exception 'Stale queue flag after moving day'; end if;
  update public.publications set platform_deferred=true where id=target;
  update public.publications set publication_method='stories' where id=target;
  if exists(select 1 from public.publications where id=target and platform_deferred)
    then raise exception 'Stale method'; end if;
  update public.publications set platform_deferred=true where id=target;
  update public.publications set status='reserve',scheduled_on=null,scheduled_time=null,schedule_slot=null where id=target;
  if exists(select 1 from public.publications where id=target and platform_deferred)
    then raise exception 'Reserve still marked'; end if;
  begin
    insert into public.publications(workspace_id,item_id,platform_key,status,publication_method,platform_deferred)
      values(ws,item,'instagram','reserve','reels',true);
    raise exception 'Marked reserve accepted' using errcode='XX000';
  exception when check_violation then null;
  end;
  update public.publications set status='scheduled',scheduled_on=day,platform_deferred=true where id=target;
  perform public.mark_scheduled_published(ws,item,day,null,day,
    jsonb_build_array(jsonb_build_object('id',target,'revision',0)));
  if not exists(select 1 from public.publications where id=target and status='published' and not platform_deferred)
    then raise exception 'Archive transition failed'; end if;
end;
$$;
rollback;

begin;
do $$
declare
  author uuid := gen_random_uuid();
  ws uuid;
  item uuid := gen_random_uuid();
  batch jsonb;
  day date := current_date - 1;
begin
  insert into auth.users (id) values (author);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', author::text, true);
  insert into public.workspaces (owner_id) values (author) returning id into ws;
  insert into public.content_items (workspace_id,id,title,format,status)
    values (ws,item,'Тест','video','ready');
  insert into public.content_variants (workspace_id,item_id,platform_key,text_body)
    select ws,item,k,'' from unnest(array['instagram','vk','tiktok']) k;
  insert into public.publications(workspace_id,item_id,platform_key,status,scheduled_on,schedule_slot,scheduled_time)
    select ws,item,k,'scheduled',day,'mon-video','19:00' from unnest(array['instagram','vk','tiktok']) k;
  select jsonb_agg(jsonb_build_object('id',id,'revision',revision)) into batch
    from public.publications where item_id=item and workspace_id=ws;
  begin
    perform public.mark_scheduled_published(ws,item,day,'mon-video',day,jsonb_set(batch,'{1,revision}','999'));
    raise exception 'Accepted stale revision' using errcode='XX000';
  exception when sqlstate 'P0001' then null;
  end;
  if (select count(*) from public.publications where item_id=item and status='scheduled') <> 3
    then raise exception 'Partial update'; end if;
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin
    perform public.mark_scheduled_published(ws,item,day,'mon-video',day,batch);
    raise exception 'Cross-workspace write';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claim.sub', author::text, true);
  begin
    perform public.mark_scheduled_published(ws,item,day,'mon-video',day+5,batch);
    raise exception 'Accepted future date';
  exception when invalid_parameter_value then null;
  end;
  perform public.mark_scheduled_published(ws,item,day,'mon-video',day,batch);
  if (select count(*) from public.publications where item_id=item and status='published'
    and published_url is null and published_on=day and schedule_slot='mon-video' and revision=1) <> 3
    then raise exception 'Publication failed'; end if;
end;
$$;
rollback;

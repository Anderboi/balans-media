begin;

do $$
declare
  owner_id uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  ws uuid;
  first_item uuid := gen_random_uuid();
  second_item uuid := gen_random_uuid();
  blocker_item uuid := gen_random_uuid();
  first_release uuid := gen_random_uuid();
  second_release uuid := gen_random_uuid();
  blocker uuid := gen_random_uuid();
  monday date := date_trunc('week', (now() at time zone 'Europe/Moscow')::date)::date + 7;
  batch jsonb;
  result jsonb;
  last_batch uuid;
begin
  if has_function_privilege('anon', 'public.apply_schedule_autofill(date,integer,jsonb)', 'execute') then
    raise exception 'Anon can apply autofill';
  end if;
  if has_column_privilege('anon', 'public.publications', 'is_pinned', 'update') then
    raise exception 'Anon can pin publications';
  end if;
  insert into auth.users(id) values(owner_id), (other_owner);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.workspaces(owner_id) values(owner_id) returning id into ws;
  insert into public.content_items(workspace_id,id,title,format,status) values
    (ws,first_item,'Первый','video','ready'), (ws,second_item,'Второй','video','ready'), (ws,blocker_item,'Занято','video','ready');
  insert into public.content_variants(workspace_id,item_id,platform_key) values
    (ws,first_item,'instagram'),(ws,second_item,'vk'),(ws,blocker_item,'vk');
  insert into public.publications(workspace_id,id,item_id,platform_key,publication_method,status) values
    (ws,first_release,first_item,'instagram','reels','reserve'),(ws,second_release,second_item,'vk','clips','reserve');
  batch := jsonb_build_array(jsonb_build_object('id',first_release,'revision',0,'date',monday,'slot','mon-video'),
    jsonb_build_object('id',second_release,'revision',0,'date',monday+2,'slot','wed-video'));

  insert into public.publications(workspace_id,id,item_id,platform_key,publication_method,status,scheduled_on,schedule_slot,scheduled_time)
    values(ws,blocker,blocker_item,'vk','clips','scheduled',monday+2,'wed-video','19:00');
  update public.publications set is_pinned=true, revision=1 where id=blocker;
  begin
    update public.publications set is_pinned=true where id=first_release;
    raise exception 'Reserve publication was pinned';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub',other_owner::text,true);
  update public.publications set is_pinned=false where id=blocker;
  if found then raise exception 'Another user unpinned the publication'; end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);

  begin
    perform public.apply_schedule_autofill(monday,0,jsonb_build_array(
      jsonb_build_object('id',blocker,'revision',1,'date',monday,'slot','mon-video')));
    raise exception 'Pinned release was accepted as an autofill candidate';
  exception when sqlstate 'PT412' then if sqlerrm <> 'release_changed' then raise; end if; end;

  begin
    perform public.apply_schedule_autofill(monday,0,batch);
    raise exception 'Occupied slot was accepted';
  exception when sqlstate 'PT409' then if sqlerrm <> 'position_occupied' then raise; end if; end;
  if (select count(*) from public.publications where id in (first_release,second_release) and status='reserve' and revision=0) <> 2
  then raise exception 'Conflict kept part of the batch'; end if;

  if not exists (select from public.publications where id=blocker and is_pinned and schedule_slot='wed-video' and revision=1)
    then raise exception 'Autofill modified the pinned release'; end if;

  update public.publications set status='reserve', scheduled_on=null, schedule_slot=null, scheduled_time=null where id=blocker;
  if exists (select from public.publications where id=blocker and is_pinned)
    then raise exception 'A returned publication retained its pin'; end if;
  update public.content_items set status='draft' where id=second_item;
  begin
    perform public.apply_schedule_autofill(monday,0,batch);
    raise exception 'Draft was accepted';
  exception when sqlstate 'PT412' then if sqlerrm <> 'release_changed' then raise; end if; end;
  update public.content_items set status='ready' where id=second_item;

  begin
    perform public.apply_schedule_autofill(monday,1,batch);
    raise exception 'Outdated template was accepted';
  exception when sqlstate 'PT412' then if sqlerrm <> 'template_changed' then raise; end if; end;

  result := public.apply_schedule_autofill(monday,0,batch);
  if jsonb_array_length(result) <> 2 or
    (select count(*) from public.publications where id in (first_release,second_release) and status='scheduled' and revision=1) <> 2
  then raise exception 'Expected two scheduled releases'; end if;
  result := public.apply_schedule_autofill(monday,0,batch);
  if jsonb_array_length(result) <> 2 or
    (select count(*) from public.publications where id in (first_release,second_release) and revision=1) <> 2
  then raise exception 'Repeated request changed the schedule'; end if;

  if has_function_privilege('anon','public.undo_schedule_autofill(date,uuid)','execute')
    or has_table_privilege('authenticated','public.schedule_autofill_history','insert') then
    raise exception 'History permissions are too broad'; end if;
  select id into strict last_batch from public.schedule_autofill_history where workspace_id=ws;
  perform set_config('request.jwt.claim.sub',other_owner::text,true);
  if exists(select from public.schedule_autofill_history where id=last_batch) then raise exception 'History leaked'; end if;
  begin
    perform public.undo_schedule_autofill(monday,last_batch);
    raise exception 'Foreign undo allowed';
  exception when sqlstate 'PT403' then null; end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  begin
    update public.publications set is_pinned=true, revision=2 where id=second_release;
    perform public.undo_schedule_autofill(monday,last_batch);
    raise exception 'Pinned undo allowed';
  exception when sqlstate 'PT412' then if sqlerrm <> 'pinned' then raise; end if; end;
  begin
    update public.publications set scheduled_on=monday+3, revision=2 where id=second_release;
    perform public.undo_schedule_autofill(monday,last_batch);
    raise exception 'Moved undo allowed';
  exception when sqlstate 'PT412' then if sqlerrm <> 'moved' then raise; end if; end;
  begin
    update public.publications set revision=2 where id=second_release;
    perform public.undo_schedule_autofill(monday,last_batch);
    raise exception 'Stale undo allowed';
  exception when sqlstate 'PT412' then if sqlerrm <> 'changed' then raise; end if; end;
  -- Roll back this successful branch to exercise the published conflict below.
  begin
    result := public.undo_schedule_autofill(monday,last_batch);
    if jsonb_array_length(result) <> 2 or
      (select count(*) from public.publications where id in (first_release,second_release) and status='reserve'
        and scheduled_on is null and schedule_slot is null and scheduled_time is null and revision=2) <> 2
      or not exists(select from public.schedule_autofill_history where reverses=last_batch)
      then raise exception 'Undo incomplete'; end if;
    begin
      perform public.undo_schedule_autofill(monday,last_batch);
      raise exception 'Double undo allowed';
    exception when sqlstate 'PT412' then if sqlerrm <> 'history_changed' then raise; end if; end;
    raise sqlstate 'ZX001';
  exception when sqlstate 'ZX001' then null; end;

  update public.publications set is_pinned=true, revision=2 where id=first_release and revision=1;
  perform public.move_publication_group(jsonb_build_object('templateRevision',0,
    'target',jsonb_build_object('date',monday+2,'slot','wed-video'),
    'publications',jsonb_build_array(jsonb_build_object('id',first_release,'revision',2))));
  if not exists (select from public.publications where id=first_release and is_pinned and schedule_slot='wed-video')
    then raise exception 'A manual move lost its pin'; end if;

  update public.publications set status='published', published_on=monday+2, revision=4 where id=first_release and revision=3;
  if not exists (select from public.publications where id=first_release and status='published' and not is_pinned)
    then raise exception 'A published release retained its pin'; end if;
  begin
    perform public.undo_schedule_autofill(monday,last_batch);
    raise exception 'Published undo allowed';
  exception when sqlstate 'PT412' then if sqlerrm <> 'published' then raise; end if; end;
  if not exists(select from public.publications where id=second_release and revision=1 and status='scheduled')
    then raise exception 'Partial undo'; end if;
end;
$$;

rollback;

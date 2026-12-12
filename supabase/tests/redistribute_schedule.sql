begin;

do $$
declare
  owner_id uuid := gen_random_uuid();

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
  insert into auth.users(id) values(owner_id);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.workspaces(owner_id) values(owner_id) returning id into ws;
  insert into public.content_items(workspace_id,id,title,format,status) values
    (ws,first_item,'Первый','video','ready'), (ws,second_item,'Второй','video','ready'), (ws,blocker_item,'Занято','video','ready');
  insert into public.content_variants(workspace_id,item_id,platform_key) values
    (ws,first_item,'instagram'),(ws,second_item,'vk'),(ws,blocker_item,'vk');
  insert into public.publications(workspace_id,id,item_id,platform_key,publication_method,status) values
    (ws,first_release,first_item,'instagram','reels','reserve'),(ws,second_release,second_item,'vk','clips','reserve');
  insert into public.publications(workspace_id,id,item_id,platform_key,publication_method,status,scheduled_on,schedule_slot,scheduled_time)
    values(ws,blocker,blocker_item,'vk','clips','scheduled',monday+2,'wed-video','19:00');
  batch := jsonb_build_array(
    jsonb_build_object('id',first_release,'revision',0,'date',monday,'slot','mon-video'),
    jsonb_build_object('id',blocker,'revision',0,'from_date',monday+2,'from_slot','wed-video','date',monday,'slot','mon-video'));
  begin
    update public.publications set is_pinned=true where id=blocker;
    perform public.apply_schedule_autofill(monday,0,batch);
    raise exception 'Pinned release moved';
  exception when sqlstate 'PT412' then if sqlerrm <> 'release_changed' then raise; end if; end;
  begin
    perform public.apply_schedule_autofill(monday,0,jsonb_set(batch,'{1,from_slot}','"fri-video"'));
    raise exception 'Wrong source accepted';
  exception when sqlstate 'PT412' then if sqlerrm <> 'release_changed' then raise; end if; end;

  result := public.apply_schedule_autofill(monday,0,batch);
  perform public.apply_schedule_autofill(monday,0,batch);
  select id into strict last_batch from public.schedule_autofill_history where workspace_id=ws;
  if (select count(*) from public.publications where schedule_slot='mon-video' and revision=1) <> 2
    then raise exception 'Mixed batch failed'; end if;
  begin
    update public.publications set status='scheduled',scheduled_on=monday+2,schedule_slot='wed-video',scheduled_time='19:00'
      where id=second_release;
    perform public.undo_schedule_autofill(monday,last_batch);
    raise exception 'Occupied source overwritten';
  exception when sqlstate 'PT412' then if sqlerrm <> 'origin_occupied' then raise; end if; end;
  result := public.undo_schedule_autofill(monday,last_batch);
  if not exists(select from public.publications where id=first_release and status='reserve' and revision=2)
    or not exists(select from public.publications where id=blocker and schedule_slot='wed-video' and revision=2)
    then raise exception 'Mixed undo failed'; end if;

  update public.publications set status='scheduled',scheduled_on=monday,schedule_slot='mon-video',scheduled_time='19:00'
    where id=second_release;
  batch := jsonb_build_array(
    jsonb_build_object('id',second_release,'revision',0,'from_date',monday,'from_slot','mon-video','date',monday+2,'slot','wed-video'),
    jsonb_build_object('id',blocker,'revision',2,'from_date',monday+2,'from_slot','wed-video','date',monday,'slot','mon-video'));
  perform public.apply_schedule_autofill(monday,0,batch);
  if not exists(select from public.publications where id=blocker and schedule_slot='mon-video')
    then raise exception 'Swap failed'; end if;
  select id into last_batch from public.schedule_autofill_history where workspace_id=ws order by seq desc limit 1;
  perform public.undo_schedule_autofill(monday,last_batch);
  if not exists(select from public.publications where id=second_release and schedule_slot='mon-video')
    or not exists(select from public.publications where id=blocker and schedule_slot='wed-video')
    then raise exception 'Swap undo failed'; end if;
end;
$$;
rollback;

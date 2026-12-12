begin;

do $$
declare
  owner_id uuid := gen_random_uuid();

  ws uuid;
  blocker uuid := gen_random_uuid();
  blocker_item uuid := gen_random_uuid();
  first_item uuid := gen_random_uuid();
  second_item uuid := gen_random_uuid();
  first_release uuid := gen_random_uuid();
  second_release uuid := gen_random_uuid();
  monday date := date_trunc('week', (now() at time zone 'Europe/Moscow')::date)::date + 7;
  batch jsonb;
  result jsonb;
  last_batch uuid;
  rev integer;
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
    (ws,first_item,'Первый','video','ready'), (ws,second_item,'Второй','video','ready'),(ws,blocker_item,'Занято','video','ready');
  insert into public.content_variants(workspace_id,item_id,platform_key) values
    (ws,first_item,'instagram'),(ws,second_item,'vk'),(ws,blocker_item,'vk');
  insert into public.publications(workspace_id,id,item_id,platform_key,publication_method,status) values
    (ws,first_release,first_item,'instagram','reels','reserve'),(ws,second_release,second_item,'vk','clips','reserve');
  if has_function_privilege('anon','public.apply_schedule_range(date,integer[],jsonb,boolean,integer)','execute')
    then raise exception 'Anonymous access'; end if;
  rev := public.save_schedule_template_version(monday+7,0,
    jsonb_build_array(jsonb_set(public.default_schedule_template()->0,'{time}','"17:30"')));
  update public.publications set status='scheduled',scheduled_on=monday-14,schedule_slot='mon-video',scheduled_time='19:00'
    where id=first_release;
  batch := jsonb_build_array(jsonb_build_object('id',first_release,'revision',0,'from_date',monday-14,
    'from_slot','mon-video','date',monday+7,'slot','mon-video'));
  begin
    perform public.apply_schedule_range(monday,array[0,rev],batch,false);
    raise exception 'Ordinary mode moved an overdue release';
  exception when sqlstate 'PT412' then if sqlerrm <> 'release_changed' then raise; end if; end;
  begin
    update public.publications set is_pinned=true where id=first_release;
    perform public.apply_schedule_range(monday,array[0,rev],batch,true);
    raise exception 'Pinned release moved';
  exception when sqlstate 'PT412' then if sqlerrm <> 'release_changed' then raise; end if; end;
  begin
    perform public.apply_schedule_range(monday,array[0,0],batch,true);
    raise exception 'Stale second week accepted';
  exception when sqlstate 'PT412' then if sqlerrm <> 'template_changed' then raise; end if; end;
  perform public.apply_schedule_range(monday,array[0,rev],batch,true);
  perform public.apply_schedule_range(monday,array[0,rev],batch,true);
  select id into strict last_batch from public.schedule_autofill_history where workspace_id=ws and week_start=monday;
  if not exists(select from public.publications where id=first_release and scheduled_time='17:30' and scheduled_on=monday+7)
    then raise exception 'Wrong time'; end if;
  perform public.undo_schedule_autofill(monday,last_batch);
  if not exists(select from public.publications where id=first_release and scheduled_on=monday-14 and scheduled_time='19:00')
    then raise exception 'Missed release not restored'; end if;
  update public.publications set scheduled_on=monday+7,scheduled_time='17:30' where id=first_release;
  batch := jsonb_build_array(
    jsonb_build_object('id',first_release,'revision',2,'from_date',monday+7,'from_slot','mon-video','date',monday,'slot','mon-video'),
    jsonb_build_object('id',second_release,'revision',0,'date',monday+7,'slot','mon-video'));
  begin
    insert into public.publications(workspace_id,id,item_id,platform_key,status,scheduled_on)
      values(ws,blocker,blocker_item,'vk','scheduled',monday+7);
    perform public.apply_schedule_range(monday,array[0,rev],batch,false,1);
    raise exception 'Daily limit bypassed';
  exception when sqlstate 'PT412' then if sqlerrm <> 'daily_limit' then raise; end if; end;
  result := public.apply_schedule_range(monday,array[0,rev],batch,false,1);
  if jsonb_array_length(result) <> 2 then raise exception 'Incomplete range'; end if;
  select id into last_batch from public.schedule_autofill_history where workspace_id=ws order by seq desc limit 1;
  perform public.undo_schedule_autofill(monday,last_batch);
  if not exists(select from public.publications where id=first_release and scheduled_on=monday+7 and scheduled_time='17:30')
    or not exists(select from public.publications where id=second_release and status='reserve')
    then raise exception 'Range undo failed'; end if;
end;
$$;
rollback;

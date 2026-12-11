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
begin
  if has_function_privilege('anon', 'public.apply_schedule_autofill(date,integer,jsonb)', 'execute') then
    raise exception 'Anon can apply autofill';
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
  batch := jsonb_build_array(jsonb_build_object('id',first_release,'revision',0,'date',monday,'slot','mon-video'),
    jsonb_build_object('id',second_release,'revision',0,'date',monday+2,'slot','wed-video'));

  insert into public.publications(workspace_id,id,item_id,platform_key,publication_method,status,scheduled_on,schedule_slot,scheduled_time)
    values(ws,blocker,blocker_item,'vk','clips','scheduled',monday+2,'wed-video','19:00');
  begin
    perform public.apply_schedule_autofill(monday,0,batch);
    raise exception 'Occupied slot was accepted';
  exception when sqlstate 'PT409' then if sqlerrm <> 'position_occupied' then raise; end if; end;
  if (select count(*) from public.publications where id in (first_release,second_release) and status='reserve' and revision=0) <> 2
  then raise exception 'Conflict kept part of the batch'; end if;

  update public.publications set status='reserve', scheduled_on=null, schedule_slot=null, scheduled_time=null where id=blocker;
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
end;
$$;

rollback;

begin;
do $$
declare
  alice uuid := gen_random_uuid();
  bob uuid := gen_random_uuid();
  ws uuid;
  item uuid := gen_random_uuid();
  release uuid := gen_random_uuid();
  fact_id uuid := gen_random_uuid();
  today date := (now() at time zone 'Europe/Moscow')::date;
  monday date := date_trunc('week', today)::date + 7;
  past date := monday - 14;
  original jsonb := public.default_schedule_template()->0;
  early jsonb := jsonb_build_array(jsonb_set(original, '{time}', '"17:30"'));
  late jsonb := jsonb_build_array(jsonb_set(original, '{time}', '"21:00"'));
  rev integer;
  payload jsonb;
begin
  if has_table_privilege('authenticated', 'public.schedule_template_versions', 'insert')
    or has_function_privilege('anon', 'public.save_schedule_template_version(date,integer,jsonb)', 'execute')
  then raise exception 'Unexpected version write privilege'; end if;
  insert into auth.users(id) values (alice), (bob);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',alice::text,true);
  insert into public.workspaces(owner_id) values(alice) returning id into ws;
  update public.workspaces set schedule_revision=8, schedule_template=jsonb_build_array(original) where id=ws;

  if public.save_schedule_template_version(monday+14,8,late) <> 9 then raise exception 'First revision'; end if;
  rev := public.save_schedule_template_version(monday,8,early);
  if rev <> 10 or public.save_schedule_template_version(monday,8,early) <> rev then raise exception 'Retry'; end if;
  if (select slots from public.read_schedule_template_version(ws,past)) <> jsonb_build_array(original)
    or (select revision from public.read_schedule_template_version(ws,today)) <> 8
    or (select slots from public.read_schedule_template_version(ws,monday+7)) <> early
    or (select slots from public.read_schedule_template_version(ws,monday+21)) <> late
  then raise exception 'Effective week'; end if;

  begin
    perform public.save_schedule_template_version(monday-7,8,'[]');
    raise exception 'Current week was accepted';
  exception when sqlstate 'PT422' then if sqlerrm <> 'future_week_required' then raise; end if; end;
  begin
    perform public.save_schedule_template_version(monday+1,rev,'[]');
    raise exception 'Tuesday was accepted';
  exception when sqlstate 'PT422' then if sqlerrm <> 'future_week_required' then raise; end if; end;
  begin
    perform public.save_schedule_template_version(monday,8,'[]');
    raise exception 'Stale revision was accepted';
  exception when sqlstate 'PT412' then null; end;

  insert into public.content_items(workspace_id,id,format,title) values(ws,item,'video','Материал');
  insert into public.content_variants(workspace_id,item_id,platform_key) values(ws,item,'instagram');
  insert into public.publications(workspace_id,id,item_id,platform_key,status,publication_method)
    values(ws,release,item,'instagram','reserve','reels');
  payload := jsonb_build_object('templateRevision',8,
    'target',jsonb_build_object('date',monday+7,'slot','mon-video'),
    'publications',jsonb_build_array(jsonb_build_object('id',release,'revision',0)));
  begin
    perform public.move_publication_group(payload);
    raise exception 'Assignment accepted the old revision';
  exception when sqlstate 'PT412' then if sqlerrm <> 'template_changed' then raise; end if; end;
  perform public.move_publication_group(payload || jsonb_build_object('templateRevision',rev));
  if (select scheduled_time from public.publications where id=release) <> time '17:30'
  then raise exception 'Assignment used the wrong template'; end if;

  payload := jsonb_build_object('requestId',fact_id,'publishedOn',past,'format','video',
    'slot',jsonb_build_object('id','mon-video','date',past,'revision',8),
    'targets',jsonb_build_array(jsonb_build_object('platformKey','vk','method','clips')));
  perform public.register_published_material(payload);
  if (select scheduled_time from public.publications where item_id=fact_id) <> (original->>'time')::time
  then raise exception 'Historical registration used a future template'; end if;
  perform public.register_published_material(payload || jsonb_build_object('requestId',gen_random_uuid(),
    'slot',jsonb_build_object('id','mon-video','date',monday+7,'revision',rev)));
  if not exists (select from public.publications where workspace_id=ws and status='published'
    and scheduled_on=monday+7 and scheduled_time=time '17:30')
  then raise exception 'Registration did not use the plan version'; end if;

  perform public.save_schedule_template_version(monday,rev,'[]');
  if (select slots from public.read_schedule_template_version(ws,monday+7)) <> '[]'
    or (select slots from public.read_schedule_template_version(ws,monday+14)) <> late
    or (select scheduled_time from public.publications where id=release) <> time '17:30'
  then raise exception 'Saving changed another version or an existing assignment'; end if;

  perform set_config('request.jwt.claim.sub',bob::text,true);
  if exists (select from public.read_schedule_template_version(ws,monday))
    or exists (select from public.schedule_template_versions where workspace_id=ws)
  then raise exception 'Foreign template was accessible'; end if;
end;
$$;
rollback;

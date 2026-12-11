begin;

do $$
declare
  owner_id uuid := gen_random_uuid();
  workspace_id uuid;
  video_id uuid := gen_random_uuid();
  conflicting_id uuid := gen_random_uuid();
  monday date := date_trunc('week', (now() at time zone 'Europe/Moscow')::date)::date + 7;
  slot jsonb := public.default_schedule_template()->0;
  version integer;
begin
  if has_function_privilege('anon', 'public.schedule_ready_video(uuid,text,date,text,integer,text[])', 'execute') then
    raise exception 'Anonymous access to ready video scheduling';
  end if;
  insert into auth.users(id) values(owner_id);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.workspaces(owner_id) values(owner_id) returning id into workspace_id;

  slot := slot || '{"platforms":["instagram","vk","tiktok"],"targets":[
    {"platformKey":"instagram","method":"reels"},{"platformKey":"vk","method":"clips"},{"platformKey":"tiktok","method":"video"}]}';
  version := public.save_schedule_template_version(monday,0,jsonb_build_array(slot));
  if public.schedule_ready_video(video_id,'Ролик с телефона',monday,'mon-video',version,array['vk','instagram']) <> video_id
    or public.schedule_ready_video(video_id,'Ролик с телефона',monday,'mon-video',version,array['instagram','vk']) <> video_id then
    raise exception 'New video or retry did not return the material id';
  end if;
  if not exists(select from public.content_items where id=video_id and status='ready' and format='video'
    and source_url is null and local_video_path is null and video_montage is null)
    or (select count(*) from public.publications where item_id=video_id and status='scheduled'
      and scheduled_on=monday and schedule_slot='mon-video' and scheduled_time=(slot->>'time')::time
      and (platform_key, publication_method) in (('instagram','reels'), ('vk','clips'))) <> 2
    or (select count(*) from public.publications where item_id=video_id) <> 2 then
    raise exception 'Video was not created without assets and scheduled as requested';
  end if;

  begin
    perform public.schedule_ready_video(conflicting_id,'Конфликт',monday,'mon-video',version,array['instagram','tiktok']);
    raise exception 'Occupied platform was overwritten';
  exception when sqlstate 'PT409' then if sqlerrm <> 'position_occupied' then raise; end if; end;
  if exists(select from public.content_items where id=conflicting_id) then raise exception 'Partial material kept'; end if;
  perform public.schedule_ready_video(conflicting_id,'Свободная площадка',monday,'mon-video',version,array['tiktok']);

  begin
    perform public.schedule_ready_video(gen_random_uuid(),'Старая версия',monday,'mon-video',0,array['instagram']);
    raise exception 'Outdated version was accepted';
  exception when sqlstate 'PT412' then null; end;
  begin
    perform public.schedule_ready_video(gen_random_uuid(),'Прошедшая дата',monday-14,'mon-video',0,array['vk']);
    raise exception 'Past assignment was accepted';
  exception when sqlstate 'PT422' then if sqlerrm <> 'past_date' then raise; end if; end;
end;
$$;

rollback;

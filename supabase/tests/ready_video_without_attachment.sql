begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  workspace uuid;
  video_id uuid := gen_random_uuid();
  release_id uuid := gen_random_uuid();
  next_monday date := date_trunc('week', (now() at time zone 'Europe/Moscow')::date)::date + 7;
begin
  insert into auth.users(id) values(owner_id);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.workspaces(owner_id) values(owner_id) returning id into workspace;
  insert into public.content_items(workspace_id,id,title,format,status)
    values(workspace,video_id,'Видео на другом устройстве','video','ready');
  insert into public.content_variants(workspace_id,item_id,platform_key)
    values(workspace,video_id,'instagram');
  insert into public.publications(workspace_id,id,item_id,platform_key,status,publication_method)
    values(workspace,release_id,video_id,'instagram','reserve','reels');

  perform public.move_publication_group(jsonb_build_object('templateRevision',0,
    'target',jsonb_build_object('date',next_monday,'slot','mon-video'),
    'publications',jsonb_build_array(jsonb_build_object('id',release_id,'revision',0))));

  if not exists(select from public.content_items where id=video_id and status='ready'
    and source_url is null and local_video_path is null and video_montage is null)
    or not exists(select from public.publications where id=release_id and status='scheduled'
      and scheduled_on=next_monday and schedule_slot='mon-video')
  then raise exception 'Ready video outside Studio was not scheduled'; end if;
end;
$$;
rollback;

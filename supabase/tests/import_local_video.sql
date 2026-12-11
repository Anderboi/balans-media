begin;

do $$
declare
  account uuid := gen_random_uuid();
  workspace uuid;
  video uuid := gen_random_uuid();
  standalone uuid := gen_random_uuid();
  payload jsonb;
  relative_path text := 'materialy/videos/Интерьер.mp4';
  plan_date date := date_trunc('week', current_date)::date + 7;
  group_targets jsonb;
begin
  if has_function_privilege('anon', 'public.import_material_into_reserve(jsonb,text[],text[],text)', 'execute') then
    raise exception 'Anonymous import permission';
  end if;
  insert into auth.users(id) values(account);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', account::text, true);
  insert into public.workspaces(owner_id) values(account) returning id into workspace;
  payload := jsonb_build_object('id',video,'workspace_id',workspace,'title','Интерьер','format','video','status','ready','text_body','');

  perform public.import_material_into_reserve(payload,array['instagram','vk'],array['reels','clips'],relative_path);
  perform public.import_material_into_reserve(payload,array['instagram','vk'],array['reels','clips'],relative_path);
  if not exists(select from public.content_items where id=video and status='ready'
    and source_url is null and local_video_path=relative_path and video_montage is null)
    or (select count(*) from public.publications where item_id=video and status='reserve') <> 2
  then raise exception 'Local reserve import'; end if;

  select jsonb_agg(jsonb_build_object('id',id,'revision',revision)) into group_targets
    from public.publications where item_id=video;
  perform public.move_publication_group(jsonb_build_object(
    'publications',group_targets,'templateRevision',0,'target',jsonb_build_object('date',plan_date,'slot','mon-video')));
  if (select count(*) from public.publications where item_id=video and status='scheduled'
    and scheduled_on=plan_date and schedule_slot='mon-video') <> 2
  then raise exception 'Local video did not fill the schedule'; end if;

  insert into public.content_items(workspace_id,id,title,format,status,local_video_path)
    values (workspace,standalone,'Ролик','video','ready',relative_path);
  update public.content_items set title='Новое название' where id=standalone;
  if not exists(select from public.content_items where id=standalone and local_video_path=relative_path) then
    raise exception 'Saving lost the local video path';
  end if;

  begin
    insert into public.content_items(workspace_id,title,format,status,local_video_path)
      values (workspace,'Некорректный файл','video','ready','../test.mp4');
    raise exception 'Relative path escaped the working folder';
  exception when check_violation then null;
  end;

  perform public.import_material_into_reserve(
    payload || jsonb_build_object('id',gen_random_uuid(),'source_url','https://example.org/video.mp4'),
    array['instagram'],array['reels']
  );
end;
$$;

rollback;

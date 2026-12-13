begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  source uuid := gen_random_uuid();
  ws uuid;
  draft uuid;
  release uuid;
  reserved uuid;
  result jsonb;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.workspaces(owner_id) values(a) returning id into ws;
  insert into public.workspaces(owner_id) values(b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  insert into public.content_items(workspace_id,id,title,format,status,text_body)
    values(ws,source,'Свет','post','ready','Тёплый оттенок');
  insert into public.content_variants(workspace_id,item_id,platform_key,text_body,hashtags)
    values(ws,source,'vk','Гостиная','#цвет'),(ws,source,'telegram','Анонс',''),(ws,source,'threads','Скрытый','');
  insert into public.publications(workspace_id,item_id,platform_key,status,published_on,published_url)
    values(ws,source,'vk','published','2026-12-01','https://example.com/1'),
      (ws,source,'telegram','published','2026-12-02',null),
      (ws,source,'vk','published','2026-12-03',null),(ws,source,'threads','reserve',null,null);
  result := public.publication_archive(array['теплый','гостиная','вк','#цвет'],'vk','post','2026-12-01','2026-12-01','yes',0);
  if result->>'releases' <> '1' or result->>'materials' <> '1' or jsonb_array_length(result->'entries') <> 3
    or result#>>'{entries,0,published_on}' <> '2026-12-03' or result#>>'{entries,2,matched}' <> 'true'
    then raise exception 'invalid search or history %',result; end if;
  if public.publication_archive('{}','','',null,null,'no',0)->>'releases' <> '2' then raise exception 'missing links'; end if;
  if public.publication_archive('{}','','',null,null,'',1)->'entries' <> '[]'::jsonb then raise exception 'bad page'; end if;
  select id into release from public.publications where published_on = '2026-12-01' and item_id = source;
  select id into reserved from public.publications where status = 'reserve' and item_id = source;
  if not public.correct_archive_publication(release,0,'2020-01-03','https://example.com/new')
    or public.correct_archive_publication(reserved,0,'2020-01-03',null)
    then raise exception 'correction status check'; end if;
  if public.correct_archive_publication(release,0,'2020-01-04',null)
    or not exists(select from public.publications where id=release and revision=1 and status='published'
      and published_on='2020-01-03' and published_url='https://example.com/new')
    then raise exception 'stale correction'; end if;
  begin
    perform public.correct_archive_publication(release,1,current_date+10,null);
    raise exception 'future date allowed';
  exception when raise_exception then if sqlerrm <> 'invalid_archive_fact' then raise; end if;
  end;
  draft := public.reuse_archive_material(source,'Повтор',array['vk']);
  if not exists(select from public.content_items where id=draft and status='draft' and text_body='Тёплый оттенок')
    or (select count(*) from public.content_variants where item_id=draft) <> 1
    or not exists(select from public.content_variants where item_id=draft and hashtags='#цвет')
    or exists(select from public.publications where item_id=draft) then raise exception 'copy failed'; end if;
  begin
    perform public.reuse_archive_material(source,'Invalid',array['threads']);
    raise exception 'unpublished channel allowed';
  exception when raise_exception then if sqlerrm <> 'invalid_archive_platform' then raise; end if;
  end;
  if (select count(*) from public.content_items) <> 2 then raise exception 'partial copy'; end if;
  insert into public.content_items(workspace_id,title,format,status,document)
    values(ws,'Заголовок','article','ready','{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Мрамор"}]}]}')
    returning id into source;
  insert into public.content_variants(workspace_id,item_id,platform_key) values(ws,source,'dzen');
  insert into public.publications(workspace_id,item_id,platform_key,status,published_on)
    values(ws,source,'dzen','published','2026-12-01');
  result := public.publication_archive(array['мрамор'],'','article',null,null,'',0);
  if result->>'materials' <> '1' or result#>>'{entries,0,excerpt}' is distinct from 'Мрамор' then
    raise exception 'article search failed %',result; end if;
  draft := public.reuse_archive_material(source,'Копия статьи','{}');
  if not exists(select from public.content_items where id=draft and document #>> '{content,0,content,0,text}'='Мрамор')
    then raise exception 'article document lost'; end if;
  insert into public.content_items(workspace_id,title,format,status,registration_request)
    values(ws,'Карусель','carousel','ready','{}') returning id into source;
  insert into public.content_variants(workspace_id,item_id,platform_key) values(ws,source,'instagram');
  insert into public.publications(workspace_id,item_id,platform_key,status,published_on)
    values(ws,source,'instagram','published','2026-12-01');
  draft := public.reuse_archive_material(source,'Копия карусели','{}','https://example.com/slides');
  if not exists(select from public.content_items where id=draft and source_url='https://example.com/slides'
    and registration_request is null) then raise exception 'carousel source missing'; end if;
  insert into public.content_items(workspace_id,title,format,status,video_montage,local_video_path)
    values(ws,'Видео','video','ready','{"project":{"title":"test"}}','videos/demo.mp4') returning id into source;
  insert into public.content_variants(workspace_id,item_id,platform_key) values(ws,source,'vk');
  insert into public.publications(workspace_id,item_id,platform_key,status,published_on)
    values(ws,source,'vk','published','2026-12-01');
  draft := public.reuse_archive_material(source,'Копия ролика',array['vk']);
  if not exists(select from public.content_items where id=draft and local_video_path='videos/demo.mp4'
    and video_montage#>>'{project,title}'='test') then raise exception 'video source missing'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  if public.correct_archive_publication(release,1,'2020-01-04',null) then raise exception 'cross-owner correction'; end if;
  if public.publication_archive('{}','','',null,null,'',0)->>'materials' <> '0' then raise exception 'archive leak'; end if;
  begin
    perform public.reuse_archive_material(source,'Invalid','{}');
    raise exception 'cross-owner copy';
  exception when raise_exception then if sqlerrm <> 'archive_source_unavailable' then raise; end if;
  end;
end $$;
rollback;

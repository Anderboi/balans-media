begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace uuid;
  video_id uuid := gen_random_uuid();
  changed integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace;
  insert into public.content_items (workspace_id, id, title, format)
    values (workspace, video_id, 'Монтаж', 'video');

  update public.content_items set status = 'ready' where id = video_id;
  if not exists (
    select from public.content_items where id = video_id and status = 'ready'
      and source_url is null and local_video_path is null and video_montage is null
  ) then raise exception 'Could not mark an external video ready'; end if;

  -- Saving a montage is still supported for the same material.
  update public.content_items set video_montage =
    '{"project":{"motionTemplateId":"clay-story"}}',
    revision = 1, status = 'ready'
    where workspace_id = workspace and id = video_id and revision = 0;
  get diagnostics changed = row_count;
  if changed <> 1 or (select source_url is not null or status <> 'ready' from public.content_items where id = video_id)
    then raise exception 'Local ready video without a link could not be registered'; end if;

  update public.content_items set video_montage =
    '{"project":{"motionTemplateId":"clay-story"},"output":{"path":"materialy/videos/test/final.mp4"}}',
    revision = 2
    where workspace_id = workspace and id = video_id and revision = 1;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Local output could not be registered'; end if;

  insert into public.content_variants (workspace_id, item_id, platform_key) values (workspace, video_id, 'telegram');
  insert into public.publications (workspace_id, item_id, platform_key, status) values (workspace, video_id, 'telegram', 'reserve');
  update public.content_items set video_montage =
    '{"project":{"motionTemplateId":"clay-story"},"output":{"path":"materialy/videos/test/final-2.mp4"}}', revision = 3
    where workspace_id = workspace and id = video_id and revision = 2;
  if (select count(*) from public.publications where item_id = video_id) <> 1
    then raise exception 'Re-render changed the publication queue'; end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  if exists (select 1 from public.content_items where id = video_id)
    then raise exception 'Another workspace can read the montage'; end if;
end;
$$;

rollback;

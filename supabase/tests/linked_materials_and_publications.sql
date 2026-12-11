begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  workspace_b uuid;
  material uuid := gen_random_uuid();
  carousel uuid := gen_random_uuid();
  release_id uuid := gen_random_uuid();
  affected integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;

  insert into public.content_items (workspace_id, id, title, format, source_url)
    values (workspace_a, material, 'Видео', 'video', 'https://example.org/video');
  insert into public.content_items (workspace_id, id, title, format, source_url)
    values (workspace_a, carousel, 'Карусель', 'carousel', 'https://example.org/slides');
  begin
    insert into public.content_items (workspace_id, title, format, status, text_body)
      values (workspace_a, 'Некорректное видео', 'video', 'ready', 'Текст поста');
    raise exception 'A video accepted a post body';
  exception when check_violation then null;
  end;
  insert into public.content_variants (workspace_id, item_id, platform_key, text_body)
    values (workspace_a, material, 'telegram', 'Версия Telegram'), (workspace_a, material, 'vk', 'Версия VK');
  insert into public.publications (workspace_id, id, item_id, platform_key, status)
    values (workspace_a, release_id, material, 'telegram', 'reserve');
  insert into public.publications (workspace_id, item_id, platform_key, status, scheduled_on)
    values (workspace_a, material, 'vk', 'scheduled', '2026-12-06');
  begin
    insert into public.publications (workspace_id, item_id, platform_key, status)
      values (workspace_a, material, 'telegram', 'reserve');
    raise exception 'A duplicate active entry was accepted';
  exception when unique_violation then null;
  end;
  update public.publications set scheduled_on = '2026-12-05', status = 'scheduled', revision = 1
    where id = release_id and revision = 0;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Reserve to schedule failed'; end if;
  update public.publications set published_on = '2026-12-04', status = 'published',
    published_url = 'https://t.me/example/12', revision = 2
    where id = release_id and revision = 1;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Schedule to archive failed'; end if;
  if (select scheduled_on from public.publications where id = release_id) <> date '2026-12-05'
    then raise exception 'History lost the original scheduled date'; end if;
  update public.publications set status = 'reserve', scheduled_on = null, published_on = null, published_url = null
    where id = release_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Archive was modified'; end if;
  insert into public.publications (workspace_id, item_id, platform_key, status)
    values (workspace_a, material, 'telegram', 'reserve');
  if (select count(*) from public.publications where item_id = material) <> 3 then
    raise exception 'Multiple platform entries or repeat publication lost';
  end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b) returning id into workspace_b;
  if exists (select 1 from public.publications where item_id = material)
    or exists (select 1 from public.content_items where id in (material, carousel))
    then raise exception 'Another workspace can read publication data'; end if;
  begin
    insert into public.publications (workspace_id, item_id, platform_key, status)
      values (workspace_b, material, 'telegram', 'reserve');
    raise exception 'Another workspace can schedule someone else''s material';
  exception when foreign_key_violation then null;
  end;
end;
$$;

rollback;

-- Filter by actual publication date. Page whole materials, never split their history.
create function public.publication_archive(
  terms text[], channel text, kind text, since_day date, until_day date,
  link_filter text, page_index integer
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with matched as (
    select p.item_id, p.id, p.published_on
    from public.publications p
    join public.workspaces w on w.id = p.workspace_id and w.owner_id = auth.uid()
    join public.platforms f on f.key = p.platform_key
    join public.content_items i on (i.workspace_id,i.id) = (p.workspace_id,p.item_id)
    join public.content_variants v on (v.workspace_id,v.item_id,v.platform_key) = (p.workspace_id,p.item_id,p.platform_key)
    where p.status = 'published'
      and (channel = '' or p.platform_key = channel)
      and (kind = '' or i.format = kind)
      and (since_day is null or p.published_on >= since_day)
      and (until_day is null or p.published_on <= until_day)
      and (link_filter = '' or (p.published_url is not null) = (link_filter = 'yes'))
      and not exists (
        select from unnest(terms) term
        where strpos(translate(lower(concat_ws(' ',i.title,i.text_body,v.text_body,v.hashtags,
          f.label,p.platform_key,case when p.platform_key='vk' then 'ВК' end,p.publication_method,
          p.published_url,case when i.format='article' then jsonb_path_query_array(i.document, '$.**.text')::text end)),
          'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё','абвгдеежзийклмнопрстуфхцчшщъыьэюяе'), term) = 0
      )
  ), materials as (
    select item_id, max(published_on) as latest, count(*) as hits from matched group by item_id
  ), page as (
    select * from materials order by latest desc, item_id limit 20 offset (greatest(page_index,0)::bigint * 20)
  ), rows as (
    select page.latest, p.item_id, p.id, p.published_on,
      jsonb_build_object('id',p.id,'item_id',p.item_id,'platform_key',p.platform_key,
        'platform',jsonb_build_object('label',f.label),'publication_method',p.publication_method,
        'status',p.status,'revision',p.revision,'published_on',p.published_on,'published_url',p.published_url,
        'scheduled_on',p.scheduled_on,'matched',m.id is not null,
        'material',jsonb_build_object('format',i.format,'title',i.title),
        'needsSource',i.format='carousel' and i.document is null and i.source_url is null,
        'excerpt',left(coalesce(nullif(btrim(v.text_body),''),nullif(btrim(i.text_body),''),
          jsonb_path_query_first(i.document,'$.**.text') #>> '{}',''),220)) as entry
    from page join public.publications p on p.item_id = page.item_id and p.status = 'published'
    join public.workspaces w on w.id = p.workspace_id and w.owner_id = auth.uid()
    join public.platforms f on f.key = p.platform_key
    join public.content_items i on (i.workspace_id,i.id) = (p.workspace_id,p.item_id)
    join public.content_variants v on (v.workspace_id,v.item_id,v.platform_key) = (p.workspace_id,p.item_id,p.platform_key)
    left join matched m on m.id = p.id
  )
  select jsonb_build_object('materials',(select count(*) from materials),
    'releases',(select count(*) from matched),
    'entries',coalesce(jsonb_agg(entry order by latest desc,item_id,published_on desc,id),'[]'::jsonb))
  from rows;
$$;

-- Copy the editable source and selected published variants atomically.
-- No publication, registration receipt, schedule assignment or pin is transferred.
create function public.reuse_archive_material(source_item uuid, new_title text, selected_keys text[], carousel_url text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  ws uuid;
  new_id uuid := gen_random_uuid();
  copied integer;
begin
  select id into ws from public.workspaces where owner_id = auth.uid();
  if ws is null or new_title is null or char_length(btrim(new_title)) not between 1 and 160
    or selected_keys is null then raise exception 'invalid_archive_copy'; end if;
  insert into public.content_items(workspace_id,id,title,format,status,document,text_body,source_url,local_video_path,video_montage)
  select ws,new_id,btrim(new_title),i.format,'draft',
    case when i.format='article' and i.document is null then '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb
      else i.document end,
    i.text_body,case when i.format='carousel' and i.document is null then coalesce(i.source_url,carousel_url)
      else i.source_url end,i.local_video_path,i.video_montage
  from public.content_items i where i.workspace_id=ws and i.id=source_item
    and not (i.format='carousel' and i.document is null and i.source_url is null and carousel_url is null)
    and exists(select from public.publications p where p.workspace_id=ws and p.item_id=i.id and p.status='published');
  if not found then raise exception 'archive_source_unavailable'; end if;

  insert into public.content_variants(workspace_id,item_id,platform_key,text_body,hashtags)
  select ws,new_id,v.platform_key,v.text_body,v.hashtags from public.content_variants v
    where v.workspace_id=ws and v.item_id=source_item and v.platform_key=any(selected_keys)
      and exists(select from public.publications p where p.workspace_id=ws and p.item_id=source_item
        and p.platform_key=v.platform_key and p.status='published');
  get diagnostics copied = row_count;
  if copied <> cardinality(selected_keys) then raise exception 'invalid_archive_platform'; end if;
  return new_id;
end $$;

revoke all on function public.publication_archive(text[],text,text,date,date,text,integer),
  public.reuse_archive_material(uuid,text,text[],text) from public,anon;
grant execute on function public.publication_archive(text[],text,text,date,date,text,integer),
  public.reuse_archive_material(uuid,text,text[],text) to authenticated;

-- Published rows remain read-only to ordinary clients. Only the fact date and link
-- can be corrected by the owner, with optimistic locking and no change to the plan.
create function public.correct_archive_publication(
  release_id uuid, expected_revision integer, actual_day date, post_url text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  today date;
begin
  select id, (now() at time zone time_zone)::date into ws,today
    from public.workspaces where owner_id = auth.uid();
  if ws is null or actual_day is null or actual_day > today or actual_day < date '0001-01-01'
    or (post_url is not null and (char_length(post_url) > 2048
      or post_url !~* '^https://[^/@?#[:space:]]+([/?#][^[:space:]]*)?$')) then
    raise exception 'invalid_archive_fact';
  end if;
  update public.publications set published_on = actual_day, published_url = post_url,
    revision = revision + 1, updated_at = now()
    where workspace_id = ws and id = release_id and status = 'published' and revision = expected_revision;
  return found;
end $$;
revoke all on function public.correct_archive_publication(uuid,integer,date,text) from public,anon;
grant execute on function public.correct_archive_publication(uuid,integer,date,text) to authenticated;

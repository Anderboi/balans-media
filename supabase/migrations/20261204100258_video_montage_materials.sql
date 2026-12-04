alter table public.content_items
  add column video_montage jsonb check (
    video_montage is null or (format = 'video' and jsonb_typeof(video_montage) = 'object'
      and video_montage ? 'project' and octet_length(video_montage::text) <= 2000000)
  ),
  add constraint content_items_montage_payload_check check (
    (format = 'article' and source_url is null and document is not null
      and document ->> 'type' is not distinct from 'doc' and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and source_url is null and document is null)
    or (format = 'video' and document is null and text_body = ''
      and (source_url is not null or status = 'draft' or nullif(video_montage #>> '{output,path}', '') is not null))
    or (format = 'carousel' and text_body = '' and (
      (document is null and source_url is not null)
      or (document is not null and document ->> 'type' is not distinct from 'carousel'
        and octet_length(document::text) <= 131072
        and case when jsonb_typeof(document -> 'slides') = 'array'
          then jsonb_array_length(document -> 'slides') between 1 and 20
          else false end)
    ))
  ),
  drop constraint content_items_linked_payload_check;

grant update (video_montage) on public.content_items to authenticated;

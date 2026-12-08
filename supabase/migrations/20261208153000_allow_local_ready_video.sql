-- A locally rendered MP4 may exist without a working-folder output path or an
-- external URL. A saved montage is the only server-side evidence available;
-- the external link remains optional for videos.
alter table public.content_items
  drop constraint content_items_montage_payload_check,
  add constraint content_items_montage_payload_check check (
    (format = 'article' and document is not null
      and document ->> 'type' is not distinct from 'doc' and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and source_url is null and document is null)
    or (format = 'video' and document is null and text_body = ''
      and (source_url is not null or status = 'draft' or video_montage is not null))
    or (format = 'carousel' and text_body = '' and (
      (document is null and source_url is not null)
      or (document is not null and document ->> 'type' is not distinct from 'carousel'
        and octet_length(document::text) <= 131072
        and case when jsonb_typeof(document -> 'slides') = 'array'
          then jsonb_array_length(document -> 'slides') between 1 and 20
          else false end)
    ))
  );

-- Widen the accepted formats while keeping all previous text and article rules.
alter table public.content_items
  add constraint content_items_supported_format_check check (format in ('article', 'post', 'carousel')),
  add constraint content_items_format_payload_check check (
    (format = 'article' and document is not null and document ->> 'type' is not distinct from 'doc'
      and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and document is null)
    or (format = 'carousel' and document is not null and document ->> 'type' is not distinct from 'carousel'
      and text_body = '' and octet_length(document::text) <= 32768
      and case when jsonb_typeof(document -> 'slides') = 'array'
        then jsonb_array_length(document -> 'slides') between 1 and 20
        else false end)
  ),
  drop constraint content_items_format_check,
  drop constraint content_items_check;

grant insert (status) on public.content_items to authenticated;

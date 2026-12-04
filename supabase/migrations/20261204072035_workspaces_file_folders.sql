alter table public.content_packages
  add column folder_name text
    check (char_length(folder_name) between 1 and 50 and folder_name ~ '^[[:alnum:]-]+$');

update public.content_packages
set folder_name = coalesce(nullif(trim(both '-' from left(regexp_replace(lower(title), '[^[:alnum:]]+', '-', 'g'), 32)), ''), 'paket')
  || '--' || left(replace(id::text, '-', ''), 16)
where folder_name is null;

create unique index content_packages_folder_idx on public.content_packages (workspace_id, lower(folder_name));
grant insert (folder_name) on public.content_packages to authenticated;

-- Carousels also carry relative paths when files are linked to the working folder.
alter table public.content_items
  add constraint content_items_format_local_payload_check check (
    (format = 'article' and document is not null and document ->> 'type' is not distinct from 'doc'
      and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and document is null)
    or (format = 'carousel' and document is not null and document ->> 'type' is not distinct from 'carousel'
      and text_body = '' and octet_length(document::text) <= 131072
      and case when jsonb_typeof(document -> 'slides') = 'array'
        then jsonb_array_length(document -> 'slides') between 1 and 20
        else false end)
  ),
  drop constraint content_items_format_payload_check;

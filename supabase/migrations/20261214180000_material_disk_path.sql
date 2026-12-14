-- A disk path is a text reference only. Managed local_video_path stays relative.
alter table public.content_items
  drop constraint content_items_source_url_check,
  add constraint content_items_source_url_check check (
    source_url is null or
    (char_length(source_url) between 9 and 2048 and source_url ~* '^https://') or
    (format in ('video', 'carousel') and char_length(source_url) <= 2048
      and source_url ~ '^[A-Za-z]:[\\/][^\\/]+([\\/][^\\/]+)*[\\/]?$'
      and substring(source_url from 4) !~ '[[:cntrl:]<>:"|?*]'
      and source_url !~ '[\\/]\.{1,2}([\\/]|$)')
  );

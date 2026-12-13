-- Only media identifiers are shared. Local file data stays in IndexedDB.
alter table public.ideas
  add column favorite boolean not null default false,
  add column media_ids uuid[] not null default '{}',
  add constraint ideas_media_ids_check check (
    cardinality(media_ids) <= 8 and coalesce(array_ndims(media_ids), 1) = 1
    and array_position(media_ids, null) is null
  ),
  add constraint ideas_deleted_metadata_check check (
    deleted_at is null or (not favorite and cardinality(media_ids) = 0)
  );

grant update (favorite, media_ids) on public.ideas to authenticated;

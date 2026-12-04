alter table public.content_items
  add column source_url text check (char_length(source_url) between 9 and 2048 and source_url ~* '^https://'),
  add constraint content_items_publication_format_check check (format in ('article', 'post', 'carousel', 'video')),
  add constraint content_items_linked_payload_check check (
    (format = 'article' and source_url is null and document is not null
      and document ->> 'type' is not distinct from 'doc' and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and source_url is null and document is null)
    or (format = 'video' and source_url is not null and document is null and text_body = '')
    or (format = 'carousel' and text_body = '' and (
      (document is null and source_url is not null)
      or (document is not null and document ->> 'type' is not distinct from 'carousel'
        and octet_length(document::text) <= 131072
        and case when jsonb_typeof(document -> 'slides') = 'array'
          then jsonb_array_length(document -> 'slides') between 1 and 20
          else false end)
    ))
  ),
  drop constraint content_items_supported_format_check,
  drop constraint content_items_format_local_payload_check;

grant insert (source_url), update (source_url) on public.content_items to authenticated;

create table public.publications (
  workspace_id uuid not null,
  id uuid not null default gen_random_uuid(),
  item_id uuid not null,
  platform_key text not null references public.platforms (key),
  status text not null check (status in ('reserve', 'scheduled', 'published')),
  scheduled_on date check (scheduled_on between date '0001-01-01' and date '9999-12-31'),
  published_on date check (published_on between date '0001-01-01' and date '9999-12-31'),
  published_url text check (char_length(published_url) between 9 and 2048 and published_url ~* '^https://'),
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, id),
  constraint publications_material_fk foreign key (workspace_id, item_id)
    references public.content_items (workspace_id, id) on delete cascade,
  constraint publications_variant_fk foreign key (workspace_id, item_id, platform_key)
    references public.content_variants (workspace_id, item_id, platform_key) on delete cascade,
  check (
    (status = 'reserve' and scheduled_on is null and published_on is null and published_url is null)
    or (status = 'scheduled' and scheduled_on is not null and published_on is null and published_url is null)
    or (status = 'published' and published_on is not null and published_url is not null)
  )
);

create unique index publications_one_active_idx on public.publications (workspace_id, item_id, platform_key)
  where status in ('reserve', 'scheduled');
create index publications_by_material_idx on public.publications (workspace_id, item_id, platform_key, updated_at desc);
create index publications_by_platform_idx on public.publications (platform_key);
create index publications_schedule_idx on public.publications (workspace_id, scheduled_on, id)
  where status = 'scheduled';
create index publications_archive_idx on public.publications (workspace_id, published_on desc, id)
  where status = 'published';

alter table public.publications enable row level security;
revoke all on table public.publications from public, anon, authenticated;
grant select on table public.publications to authenticated;
grant insert (workspace_id, id, item_id, platform_key, status, scheduled_on, published_on, published_url)
  on public.publications to authenticated;
grant update (status, scheduled_on, published_on, published_url, revision, updated_at)
  on public.publications to authenticated;

create policy publications_read_own on public.publications for select to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));
create policy publications_create_own on public.publications for insert to authenticated
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));
create policy publications_update_unpublished on public.publications for update to authenticated
  using (status <> 'published' and workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())))
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

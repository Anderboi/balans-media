create table public.platforms (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{0,47}$'),
  label text not null,
  position integer not null unique
);

insert into public.platforms (key, label, position) values
  ('dzen', 'Дзен', 1), ('instagram', 'Instagram', 2), ('vk', 'VK', 3),
  ('telegram', 'Telegram', 4), ('threads', 'Threads', 5),
  ('youtube_shorts', 'YouTube Shorts', 6), ('tiktok', 'TikTok', 7);

create table public.content_packages (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  idea_id uuid,
  title text not null check (char_length(title) between 1 and 160 and title ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  primary key (workspace_id, id),
  foreign key (workspace_id, idea_id) references public.ideas (workspace_id, id)
);

create table public.content_items (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  package_id uuid,
  idea_id uuid,
  title text not null check (char_length(title) between 1 and 160 and title ~ '[^[:space:]]'),
  format text not null check (format in ('article', 'post')),
  status text not null default 'draft' check (status in ('draft', 'ready')),
  document jsonb,
  text_body text not null default '' check (char_length(text_body) <= 50000),
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, id),
  foreign key (workspace_id, package_id) references public.content_packages (workspace_id, id),
  foreign key (workspace_id, idea_id) references public.ideas (workspace_id, id),
  check (
    (format = 'article' and document is not null and document ->> 'type' is not distinct from 'doc'
      and octet_length(document::text) <= 500000 and text_body = '')
    or (format = 'post' and document is null)
  )
);

create table public.content_variants (
  workspace_id uuid not null,
  item_id uuid not null,
  platform_key text not null references public.platforms (key),
  text_body text not null default '' check (char_length(text_body) <= 30000),
  hashtags text not null default '' check (char_length(hashtags) <= 1000),
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, item_id, platform_key),
  foreign key (workspace_id, item_id) references public.content_items (workspace_id, id) on delete cascade
);

create index content_packages_idea_idx on public.content_packages (workspace_id, idea_id);
create index content_items_package_idx on public.content_items (workspace_id, package_id);
create index content_items_idea_idx on public.content_items (workspace_id, idea_id);
create index content_items_recent_idx on public.content_items (workspace_id, status, updated_at desc, id desc);
create index content_variants_platform_idx on public.content_variants (platform_key);

alter table public.platforms enable row level security;
alter table public.content_packages enable row level security;
alter table public.content_items enable row level security;
alter table public.content_variants enable row level security;

revoke all on table public.platforms, public.content_packages, public.content_items, public.content_variants
  from public, anon, authenticated;
grant select on public.platforms, public.content_packages, public.content_items, public.content_variants to authenticated;
grant insert (workspace_id, id, title, idea_id) on public.content_packages to authenticated;
grant insert (workspace_id, id, package_id, idea_id, title, format, document, text_body) on public.content_items to authenticated;
grant insert (workspace_id, item_id, platform_key, text_body, hashtags) on public.content_variants to authenticated;
grant update (title, status, document, text_body, revision, updated_at) on public.content_items to authenticated;
grant update (text_body, hashtags, revision, updated_at) on public.content_variants to authenticated;

create policy platforms_read on public.platforms for select to authenticated using (true);

create policy content_packages_read_own on public.content_packages for select to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));
create policy content_packages_create_own on public.content_packages for insert to authenticated
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

create policy content_items_read_own on public.content_items for select to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));
create policy content_items_create_own on public.content_items for insert to authenticated
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));
create policy content_items_update_own on public.content_items for update to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())))
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

create policy content_variants_read_own on public.content_variants for select to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));
create policy content_variants_create_own on public.content_variants for insert to authenticated
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));
create policy content_variants_update_own on public.content_variants for update to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())))
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

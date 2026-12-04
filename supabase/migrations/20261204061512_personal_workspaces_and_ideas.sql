create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null default 'Balans',
  time_zone text not null default 'Europe/Moscow',
  created_at timestamptz not null default now()
);

create table public.ideas (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160 and title ~ '[^[:space:]]'),
  note text not null default '' check (char_length(note) <= 5000),
  created_at timestamptz not null default now()
    check (created_at >= timestamptz '0001-01-01 00:00:00+00' and created_at < timestamptz '10000-01-01 00:00:00+00'),
  primary key (workspace_id, id)
);

create index ideas_workspace_recent_idx on public.ideas (workspace_id, created_at desc, id desc);

alter table public.workspaces enable row level security;
alter table public.ideas enable row level security;

revoke all on table public.workspaces, public.ideas from public, anon, authenticated;
grant select on table public.workspaces, public.ideas to authenticated;
grant insert (owner_id) on public.workspaces to authenticated;
grant insert on public.ideas to authenticated;

create policy workspaces_read_own on public.workspaces for select to authenticated
  using (owner_id = (select auth.uid()));

create policy workspaces_create_own on public.workspaces for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy ideas_read_in_own_workspace on public.ideas for select to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

create policy ideas_create_in_own_workspace on public.ideas for insert to authenticated
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

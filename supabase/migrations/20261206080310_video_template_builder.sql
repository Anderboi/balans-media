create table public.video_templates (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  version integer not null default 1 check (version > 0),
  archived boolean not null default false,
  definition jsonb not null check (jsonb_typeof(definition) = 'object'
    and definition @> '{"schemaVersion":1}'::jsonb and octet_length(definition::text) <= 150000),
  primary key (workspace_id, id)
);

create table public.motion_component_approvals (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  component_key text not null check (component_key ~ '^(layout|motion):[A-Za-z0-9-]+:v[1-9][0-9]*$' and length(component_key) <= 80),
  status text not null check (status in ('Draft', 'Approved', 'Archived')),
  primary key (workspace_id, component_key)
);

alter table public.video_templates enable row level security;
alter table public.motion_component_approvals enable row level security;

revoke all on public.video_templates, public.motion_component_approvals from public, anon, authenticated;
grant select on public.video_templates, public.motion_component_approvals to authenticated;
grant insert (workspace_id, id, title, definition) on public.video_templates to authenticated;
grant update (title, definition, archived, version) on public.video_templates to authenticated;
grant insert (workspace_id, component_key, status) on public.motion_component_approvals to authenticated;
grant update (status) on public.motion_component_approvals to authenticated;
grant insert (video_montage) on public.content_items to authenticated;

create policy video_templates_own on public.video_templates for all to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())))
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

create policy motion_component_approvals_own on public.motion_component_approvals for all to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())))
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

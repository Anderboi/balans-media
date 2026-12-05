alter table public.ideas
  add column revision integer not null default 0 check (revision >= 0),
  add column deleted_at timestamptz,
  add constraint ideas_deleted_content_check check (
    deleted_at is null or (title = 'Удалённая идея' and note = '')
  );

grant update (title, note, revision, deleted_at) on public.ideas to authenticated;
create policy ideas_update_own_active on public.ideas for update to authenticated
  using (deleted_at is null and workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())))
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

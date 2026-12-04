grant delete on public.content_items to authenticated;

create policy content_items_delete_own on public.content_items for delete to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

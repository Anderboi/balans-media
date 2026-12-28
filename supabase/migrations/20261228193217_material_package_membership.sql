-- Existing workspace RLS and the composite (workspace_id, package_id)
-- foreign key keep package membership within the owner's workspace.
grant update (package_id) on public.content_items to authenticated;

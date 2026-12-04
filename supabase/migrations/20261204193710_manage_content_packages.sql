alter table public.content_items
  drop constraint content_items_workspace_id_package_id_fkey,
  add constraint content_items_workspace_id_package_id_fkey
    foreign key (workspace_id, package_id) references public.content_packages (workspace_id, id)
    on delete set null (package_id);

grant update (title) on public.content_packages to authenticated;
grant delete on public.content_packages to authenticated;

create policy content_packages_update_own on public.content_packages for update to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())))
  with check (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

create policy content_packages_delete_own on public.content_packages for delete to authenticated
  using (workspace_id in (select id from public.workspaces where owner_id = (select auth.uid())));

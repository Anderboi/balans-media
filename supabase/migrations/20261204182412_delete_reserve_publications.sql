grant delete on public.publications to authenticated;

create policy publications_delete_own_reserve on public.publications for delete to authenticated
  using (status = 'reserve' and workspace_id in (
    select id from public.workspaces where owner_id = (select auth.uid())
  ));

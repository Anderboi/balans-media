-- The existing foreign key removes releases when their platform variant is
-- deleted. Keep that operation behind a narrow RPC so published history can
-- be protected and no table-wide DELETE grant is needed.
create function public.delete_studio_platform(
  material_id uuid,
  selected_platform text,
  expected_revision integer,
  expected_created_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_workspace uuid;
  current_revision integer;
  current_created_at timestamptz;
begin
  if material_id is null or selected_platform is null or expected_revision is null or expected_revision < 0
    or expected_created_at is null then
    return 'invalid';
  end if;

  select id into owner_workspace from public.workspaces where owner_id = (select auth.uid());
  if not found then return 'access_denied'; end if;

  -- Lock the variant against revision changes and new releases referencing it.
  select revision, created_at into current_revision, current_created_at from public.content_variants
    where workspace_id = owner_workspace and item_id = material_id and platform_key = selected_platform
    for update;
  if not found then return 'missing'; end if;
  if current_revision <> expected_revision or current_created_at <> expected_created_at then
    return 'changed';
  end if;

  -- Wait for existing release edits before checking whether any went live.
  perform 1 from public.publications
    where workspace_id = owner_workspace and item_id = material_id and platform_key = selected_platform
    order by id for update;
  if exists (
    select 1 from public.publications
    where workspace_id = owner_workspace and item_id = material_id and platform_key = selected_platform and status = 'published'
  ) then
    return 'published';
  end if;

  delete from public.content_variants
    where workspace_id = owner_workspace and item_id = material_id and platform_key = selected_platform;
  return 'deleted';
end;
$$;

revoke all on function public.delete_studio_platform(uuid, text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.delete_studio_platform(uuid, text, integer, timestamptz) to authenticated;

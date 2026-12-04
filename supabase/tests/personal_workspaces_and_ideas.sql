-- Run as a database administrator. The temporary identities and rows are rolled back.
begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace_a uuid;
  workspace_b uuid;
  local_idea uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (owner_a), (owner_b);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);

  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace_a;
  insert into public.workspaces (owner_id) values (owner_a) on conflict (owner_id) do nothing;
  if (select count(*) from public.workspaces) <> 1 then
    raise exception 'Expected one visible personal workspace';
  end if;

  begin
    insert into public.workspaces (owner_id) values (owner_b);
    raise exception 'Created a workspace on behalf of another user';
  exception when insufficient_privilege then null;
  end;

  insert into public.ideas (workspace_id, id, title) values (workspace_a, local_idea, 'Первая идея');
  insert into public.ideas (workspace_id, id, title) values (workspace_a, local_idea, 'Повтор')
    on conflict (workspace_id, id) do nothing;
  if (select count(*) from public.ideas) <> 1
     or (select title from public.ideas where id = local_idea) <> 'Первая идея' then
    raise exception 'Repeat import changed the existing idea';
  end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  insert into public.workspaces (owner_id) values (owner_b) returning id into workspace_b;
  if exists (select 1 from public.workspaces where id = workspace_a)
     or exists (select 1 from public.ideas where workspace_id = workspace_a) then
    raise exception 'Second user can read private data';
  end if;

  begin
    insert into public.ideas (workspace_id, title) values (workspace_a, 'Чужая идея');
    raise exception 'Second user inserted into a workspace they do not own';
  exception when insufficient_privilege then null;
  end;

  insert into public.ideas (workspace_id, id, title) values (workspace_b, local_idea, 'Моя идея');
  if (select count(*) from public.ideas) <> 1
     or (select title from public.ideas where id = local_idea) <> 'Моя идея' then
    raise exception 'Import identity is not scoped to each workspace';
  end if;

  if has_table_privilege('anon', 'public.ideas', 'select, insert')
     or has_table_privilege('anon', 'public.workspaces', 'select, insert') then
    raise exception 'Anonymous role has table privileges';
  end if;
end;
$$;

rollback;

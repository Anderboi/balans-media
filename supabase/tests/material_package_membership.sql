-- Run only in a disposable test database after applying migrations.
begin;
do $$
declare
  author uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  ws uuid;
  other_ws uuid;
  own_package uuid := gen_random_uuid();
  other_package uuid := gen_random_uuid();
  material uuid := gen_random_uuid();
begin
  if has_column_privilege('anon', 'public.content_items', 'package_id', 'update')
    then raise exception 'Anonymous package write'; end if;
  insert into auth.users (id) values (author), (other_user);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  insert into public.workspaces(owner_id) values(other_user) returning id into other_ws;
  insert into public.content_packages(workspace_id, id, title) values(other_ws, other_package, 'Other');
  perform set_config('request.jwt.claim.sub', author::text, true);
  insert into public.workspaces(owner_id) values(author) returning id into ws;
  insert into public.content_packages(workspace_id, id, title) values(ws, own_package, 'Own');
  insert into public.content_items(workspace_id, id, format, title, text_body)
    values(ws, material, 'post', 'Original', 'Keep this text');

  update public.content_items set package_id = own_package, revision = 1
    where workspace_id = ws and id = material and revision = 0 and package_id is null;
  if not found then raise exception 'Owner could not add material to package'; end if;
  update public.content_items set title = 'Stale' where id = material and revision = 0;
  if found then raise exception 'Stale revision accepted'; end if;
  begin
    update public.content_items set package_id = other_package where id = material;
    raise exception 'Cross-workspace package accepted';
  exception when foreign_key_violation then null;
  end;
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  update public.content_items set package_id = null where id = material;
  if found then raise exception 'Another user edited the material'; end if;
  perform set_config('request.jwt.claim.sub', author::text, true);
  update public.content_items set package_id = null, revision = 2
    where id = material and package_id = own_package and revision = 1;
  if not exists (select 1 from public.content_items where id = material and revision = 2
    and package_id is null and title = 'Original' and text_body = 'Keep this text')
    then raise exception 'Material not preserved'; end if;
end $$;
rollback;

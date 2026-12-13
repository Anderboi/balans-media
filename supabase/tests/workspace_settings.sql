begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  prefs jsonb := '{"channels":{"vk":{"account":"@studio","enabled":true,"hidden":["video"]}},"categories":["Дом"]}';
begin
  insert into auth.users(id) values (a), (b);
  insert into public.workspaces(owner_id) values (a), (b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', a::text, true);
  if public.save_workspace_settings(0,'Asia/Omsk',prefs) is distinct from 1 then raise exception 'save failed'; end if;
  if public.save_workspace_settings(0,'UTC',prefs) is not null then raise exception 'stale write'; end if;
  if not exists(select from public.workspaces where preferences = prefs and time_zone = 'Asia/Omsk') then
    raise exception 'preferences missing';
  end if;
  begin
    update public.workspaces set time_zone = 'UTC';
    raise exception 'direct write permitted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', b::text, true);
  if exists (select from public.workspaces where owner_id = a or preferences_revision <> 0) then
    raise exception 'isolation failure';
  end if;
  if has_function_privilege('anon','public.save_workspace_settings(integer,text,jsonb)','execute') then
    raise exception 'anonymous access';
  end if;
end $$;
rollback;

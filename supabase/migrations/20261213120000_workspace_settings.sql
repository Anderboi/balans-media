-- Existing owner-only SELECT policy applies. No direct UPDATE grant.
alter table public.workspaces
  add column preferences jsonb not null default '{"channels":{},"categories":[]}'::jsonb,
  add column preferences_revision integer not null default 0;

create function public.save_workspace_settings(expected_revision integer, zone_name text, prefs jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  result integer;
  owner_uid uuid := auth.uid();
  channel record;
begin
  if owner_uid is null or expected_revision is null or expected_revision < 0 or
     zone_name is null or zone_name not in ('Europe/Kaliningrad', 'Europe/Moscow', 'Europe/Samara', 'Asia/Yekaterinburg', 'Asia/Omsk', 'Asia/Novosibirsk', 'Asia/Krasnoyarsk', 'Asia/Irkutsk', 'Asia/Yakutsk', 'Asia/Vladivostok', 'Asia/Magadan', 'Asia/Kamchatka', 'Europe/Minsk', 'Asia/Almaty', 'Asia/Tbilisi', 'Asia/Dubai', 'Europe/Istanbul', 'Asia/Bangkok', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'UTC') or
     prefs is null or jsonb_typeof(prefs) <> 'object' or octet_length(prefs::text) > 32768 or
     not (prefs ?& array['channels','categories']) or prefs - 'channels' - 'categories' <> '{}'::jsonb or
     jsonb_typeof(prefs->'channels') <> 'object' or jsonb_typeof(prefs->'categories') <> 'array' then
    raise exception 'invalid settings';
  end if;
  if jsonb_array_length(prefs->'categories') > 30 or exists (
    select 1 from jsonb_array_elements(prefs->'categories') as c(val)
    where jsonb_typeof(val) <> 'string' or char_length(btrim(val #>> '{}')) not between 1 and 40
  ) then raise exception 'invalid categories'; end if;
  for channel in select * from jsonb_each(prefs->'channels') loop
    if not exists (select 1 from public.platforms where key = channel.key) or
      jsonb_typeof(channel.value) <> 'object' or not (channel.value ?& array['account','enabled','hidden']) or
      channel.value - 'account' - 'enabled' - 'hidden' <> '{}'::jsonb or
      jsonb_typeof(channel.value->'account') <> 'string' or char_length(channel.value->>'account') > 80 or
      jsonb_typeof(channel.value->'enabled') <> 'boolean' or jsonb_typeof(channel.value->'hidden') <> 'array' or
      jsonb_array_length(channel.value->'hidden') > 4 or
      not ('["article","post","carousel","video"]'::jsonb @> (channel.value->'hidden')) then
      raise exception 'invalid channel';
    end if;
  end loop;
  update public.workspaces set time_zone = zone_name, preferences = prefs, preferences_revision = preferences_revision + 1
    where owner_id = owner_uid and preferences_revision = expected_revision
    returning preferences_revision into result;
  return result;
end $$;
revoke all on function public.save_workspace_settings(integer,text,jsonb) from public, anon;
grant execute on function public.save_workspace_settings(integer,text,jsonb) to authenticated;

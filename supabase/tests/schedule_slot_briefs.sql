begin;

do $$
declare
  account uuid := gen_random_uuid();
  workspace uuid;
  monday date := date_trunc('week', (now() at time zone 'Europe/Moscow')::date)::date + 7;
  brief_text text := 'Структура' || chr(10) || repeat('Советы. ', 420);
  detailed jsonb;
  invalid jsonb;
  revision integer;
begin
  insert into auth.users(id) values(account);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',account::text,true);
  insert into public.workspaces(owner_id) values(account) returning id into workspace;

  select jsonb_agg(value || jsonb_build_object('brief',brief_text) order by ord)
    into detailed from jsonb_array_elements(public.default_schedule_template()) with ordinality as source(value,ord);
  if octet_length(detailed::text) <= 48000 then raise exception 'Test must exceed old template limit'; end if;
  revision := public.save_schedule_template_version(monday,0,detailed);
  if (select slots from public.read_schedule_template_version(workspace,monday+7)) is distinct from detailed
    or (select slots from public.read_schedule_template_version(workspace,monday-7))
      is distinct from public.default_schedule_template()
  then raise exception 'Brief was lost or changed an earlier week'; end if;

  foreach invalid in array array['123'::jsonb,'null'::jsonb,to_jsonb(repeat('x',4001))] loop
    begin
      perform public.save_schedule_template_version(monday,revision,jsonb_set(detailed,'{0,brief}',invalid));
      raise exception 'Invalid brief was accepted';
    exception when sqlstate 'PT422' then if sqlerrm <> 'invalid_template' then raise; end if;
    end;
  end loop;

  perform public.save_schedule_template_version(monday,revision,detailed #- '{0,brief}');
  if (select (slots->0) ? 'brief' from public.read_schedule_template_version(workspace,monday+7)) then
    raise exception 'Clearing a brief did not persist';
  end if;
end;
$$;

rollback;

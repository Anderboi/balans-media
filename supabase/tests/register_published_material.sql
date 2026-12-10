-- Run on a disposable database with all migrations installed.
begin;
do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  ws uuid;
  base jsonb;
  req jsonb;
  bad jsonb;
  material uuid;
  other uuid;
  monday date := date_trunc('week', current_date)::date - 7;
  code text;
  targets jsonb := '[{"platformKey":"instagram","method":"reels"},{"platformKey":"vk","method":"clips","url":"https://vk.com/example"},{"platformKey":"tiktok","method":"video","url":"https://tiktok.com/example"}]';
begin
  if has_function_privilege('anon','public.register_published_material(jsonb)','execute') then raise exception 'anon grant'; end if;
  insert into auth.users(id) values (owner_a),(owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  insert into public.workspaces(owner_id) values(owner_a) returning id into ws;
  base := jsonb_build_object('requestId',gen_random_uuid(),'publishedOn',monday+1,'format','video','slot',null,'targets',targets);
  material := public.register_published_material(base);
  if (select count(*) from public.publications where item_id=material and status='published'
      and scheduled_on is null and schedule_slot is null and published_on=monday+1) <> 3
    or (select count(*) from public.content_variants where item_id=material) <> 3
    or not exists(select from public.publications where item_id=material and platform_key='instagram' and published_url is null)
    or not exists(select from public.publications where item_id=material and platform_key='vk' and published_url='https://vk.com/example')
    then raise exception 'outside registration'; end if;
  if public.register_published_material(base) <> material then raise exception 'retry'; end if;
  req := base || jsonb_build_object('requestId',gen_random_uuid(),'slot',jsonb_build_object(
    'id','mon-video','date',monday,'revision',0),'targets',jsonb_build_array(targets->0));
  other := public.register_published_material(req);
  if not exists(select from public.content_items i join public.publications p on p.item_id=i.id and p.workspace_id=i.workspace_id
    where i.id=other and i.title=(public.default_schedule_template()->0->>'title') and i.document is null
    and p.scheduled_on=monday and p.published_on=monday+1 and p.scheduled_time='19:00' and p.status='published')
    then raise exception 'slot registration'; end if;
  foreach code in array array['position_occupied','template_changed','slot_incompatible','future_date','invalid_url','request_conflict'] loop
    bad := req || jsonb_build_object('requestId',gen_random_uuid());
    case code
      when 'position_occupied' then bad := bad || jsonb_build_object('targets',jsonb_build_array(targets->1,targets->0));
      when 'template_changed' then bad := jsonb_set(bad,'{slot,revision}','1');
      when 'slot_incompatible' then bad := jsonb_set(bad,'{targets}',jsonb_build_array(targets->2));
      when 'future_date' then bad := bad || jsonb_build_object('publishedOn',current_date+3);
      when 'invalid_url' then bad := jsonb_set(bad,'{targets,0,url}','"http://example.org"');
      when 'request_conflict' then bad := base || '{"title":"other"}';
    end case;
    begin
      perform public.register_published_material(bad);
      raise exception 'unexpected success %',code;
    exception when raise_exception then
      if sqlerrm <> code then raise; end if;
    end;
    if code <> 'request_conflict' and exists(select from public.content_items where id=(bad->>'requestId')::uuid)
      then raise exception 'partial material'; end if;
  end loop;
  update public.publications set status='scheduled',published_on=null where item_id=other;
  begin
    perform public.register_published_material(req || jsonb_build_object('requestId',gen_random_uuid()));
    raise exception 'overwrote scheduled';
  exception when raise_exception then if sqlerrm <> 'position_occupied' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  begin
    perform public.register_published_material(base);
    raise exception 'foreign workspace';
  exception when raise_exception then if sqlerrm <> 'access_denied' then raise; end if; end;
end;
$$;
rollback;

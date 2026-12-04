begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  workspace uuid;
  first_item uuid := gen_random_uuid();
  second_item uuid := gen_random_uuid();
  first_entry uuid;
  changed integer;
begin
  insert into auth.users (id) values (owner_a), (owner_b);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  insert into public.workspaces (owner_id) values (owner_a) returning id into workspace;
  update public.workspaces set schedule_template = '[]', schedule_revision = 1 where id = workspace and schedule_revision = 0;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Owner could not save weekly template'; end if;

  insert into public.content_items (workspace_id, id, title, format) values
    (workspace, first_item, 'Первый ролик', 'video'), (workspace, second_item, 'Второй ролик', 'video');
  insert into public.content_variants (workspace_id, item_id, platform_key) values
    (workspace, first_item, 'vk'), (workspace, second_item, 'vk'), (workspace, second_item, 'instagram');
  insert into public.publications (workspace_id, item_id, platform_key, status) values (workspace, first_item, 'vk', 'reserve') returning id into first_entry;
  insert into public.publications (workspace_id, item_id, platform_key, status) values
    (workspace, second_item, 'vk', 'reserve'), (workspace, second_item, 'instagram', 'reserve');
  update public.publications set status = 'scheduled', scheduled_on = '2026-12-07', schedule_slot = 'mon-video', scheduled_time = '19:00', revision = 1 where id = first_entry;
  if (select scheduled_time from public.publications where id = first_entry) is distinct from time '19:00'
    then raise exception 'Placement time was not saved'; end if;

  begin
    update public.publications set status = 'scheduled', scheduled_on = '2026-12-07', schedule_slot = 'mon-video', scheduled_time = '19:00'
      where item_id = second_item and platform_key = 'vk';
    raise exception 'Duplicate slot assignment accepted';
  exception when unique_violation then null;
  end;
  update public.publications set status = 'scheduled', scheduled_on = '2026-12-07', schedule_slot = 'mon-video', scheduled_time = '19:00'
    where item_id = second_item and platform_key = 'instagram';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Different platform could not use the slot'; end if;
  update public.publications set status = 'reserve', scheduled_on = null, schedule_slot = null, scheduled_time = null where id = first_entry;
  if not exists (select 1 from public.publications where id = first_entry and status = 'reserve' and scheduled_time is null)
    then raise exception 'Return to reserve did not clear the assignment'; end if;

  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  update public.workspaces set schedule_template = '[]' where id = workspace;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Other account changed a template'; end if;
  if exists (select 1 from public.publications where workspace_id = workspace) then raise exception 'Other account can see assignments'; end if;
end;
$$;

rollback;

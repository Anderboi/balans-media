create function public.mark_scheduled_published(
  target_workspace uuid, target_item uuid, plan_day date, slot_key text, actual_day date, releases jsonb
) returns setof public.publications
language plpgsql security invoker set search_path = ''
as $$
declare
  changed integer;
begin
  if jsonb_typeof(releases) is distinct from 'array' or jsonb_array_length(releases) not between 1 and 20
     or not exists (select from public.workspaces w where w.id = target_workspace
       and w.owner_id = auth.uid() and actual_day <= (now() at time zone w.time_zone)::date)
  then raise exception 'Invalid publication request' using errcode = '22023'; end if;

  return query
    update public.publications p
       set status = 'published', published_on = actual_day, published_url = nullif(trim(r.url), ''),
           revision = p.revision + 1, updated_at = now()
      from jsonb_to_recordset(releases) as r(id uuid, revision integer, url text)
     where p.workspace_id = target_workspace and p.item_id = target_item
       and p.status = 'scheduled' and p.scheduled_on = plan_day
       and p.schedule_slot is not distinct from slot_key
       and p.id = r.id and p.revision = r.revision
    returning p.*;
  get diagnostics changed = row_count;
  -- A stale revision, duplicate ID or different slot rolls back the whole selection.
  if changed <> jsonb_array_length(releases) then
    raise exception 'Publication selection changed' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.mark_scheduled_published(uuid,uuid,date,text,date,jsonb) from public, anon;
grant execute on function public.mark_scheduled_published(uuid,uuid,date,text,date,jsonb) to authenticated;

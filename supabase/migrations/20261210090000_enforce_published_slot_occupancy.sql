-- UI-02E.2A
-- Scheduled and published releases occupy one weekly-template position per
-- platform: (workspace_id, scheduled_on, schedule_slot, platform_key).
--
-- Before applying, run supabase/checks/ui02e2a_slot_occupancy_conflicts.sql
-- and resolve every returned group manually. The DO block fails the migration
-- before any index change while duplicates remain.
--
-- The new index is created before the old scheduled-only index is dropped, so
-- a failed build leaves the previous protection in place. The statement runs
-- inside the standard transactional migration; for a large table build the
-- index concurrently in a separate non-transactional step.

do $$
begin
  if exists (
    select 1
    from public.publications
    where status in ('scheduled', 'published') and schedule_slot is not null
    group by workspace_id, scheduled_on, schedule_slot, platform_key
    having count(*) > 1
  ) then
    raise exception 'UI-02E.2A: occupied slot duplicates exist; resolve them before applying this migration';
  end if;
end;
$$;

create unique index publications_unique_occupied_slot_platform
  on public.publications (workspace_id, scheduled_on, schedule_slot, platform_key)
  where status in ('scheduled', 'published') and schedule_slot is not null;

drop index if exists public.publications_unique_scheduled_slot_platform;

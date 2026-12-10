-- UI-02E.2A — read-only preflight before
-- supabase/migrations/20261210090000_enforce_published_slot_occupancy.sql.
--
-- Run as an administrator (not with a publishable/anon key). The query does not
-- modify data. A non-empty result lists weekly-template positions that violate
-- the invariant and would block the unique index.
--
-- One row = one conflicting position.
select
  workspace_id,
  scheduled_on,
  schedule_slot,
  platform_key,
  count(*) as occupants,
  array_agg(id order by status, id) as publication_ids,
  array_agg(status order by status, id) as statuses
from public.publications
where status in ('scheduled', 'published')
  and schedule_slot is not null
group by workspace_id, scheduled_on, schedule_slot, platform_key
having count(*) > 1
order by scheduled_on, workspace_id, schedule_slot, platform_key;

-- Detailed rows for manual resolution. Read-only as well.
select
  p.workspace_id,
  p.scheduled_on,
  p.schedule_slot,
  p.platform_key,
  p.id,
  p.item_id,
  p.status,
  p.published_on,
  p.published_url
from public.publications p
where p.status in ('scheduled', 'published')
  and p.schedule_slot is not null
  and (p.workspace_id, p.scheduled_on, p.schedule_slot, p.platform_key) in (
    select workspace_id, scheduled_on, schedule_slot, platform_key
    from public.publications
    where status in ('scheduled', 'published') and schedule_slot is not null
    group by workspace_id, scheduled_on, schedule_slot, platform_key
    having count(*) > 1
  )
order by p.scheduled_on, p.workspace_id, p.schedule_slot, p.platform_key, p.status, p.id;

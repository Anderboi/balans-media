alter table public.workspaces
  add column schedule_template jsonb check (schedule_template is null or
    (jsonb_typeof(schedule_template) = 'array' and octet_length(schedule_template::text) <= 48000)),
  add column schedule_revision integer not null default 0 check (schedule_revision >= 0);

grant update (schedule_template, schedule_revision) on public.workspaces to authenticated;
create policy workspaces_update_own_schedule on public.workspaces for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

alter table public.publications
  add column schedule_slot text check (schedule_slot ~ '^[a-z0-9-]{1,64}$'),
  add column scheduled_time time(0),
  add constraint publications_slot_time_check check (
    (schedule_slot is null and scheduled_time is null) or
    (schedule_slot is not null and scheduled_time is not null and scheduled_on is not null and status <> 'reserve')
  );

grant update (schedule_slot, scheduled_time) on public.publications to authenticated;
create unique index publications_unique_scheduled_slot_platform
  on public.publications (workspace_id, scheduled_on, schedule_slot, platform_key)
  where status = 'scheduled' and schedule_slot is not null;

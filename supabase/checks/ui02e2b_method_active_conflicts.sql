-- UI-02E.2B — read-only preflight before
-- supabase/migrations/20261210120000_publication_methods.sql.
--
-- Run as an administrator. No data is modified.
--
-- 1. Active releases that would violate publications_one_active_method_idx.
--    The previous index was stricter, so a healthy database normally returns
--    no rows; a non-empty result blocks the index build.
select
  workspace_id,
  item_id,
  platform_key,
  coalesce(publication_method, '') as method_key,
  count(*) as active_releases,
  array_agg(id order by id) as publication_ids
from public.publications
where status in ('reserve', 'scheduled')
group by workspace_id, item_id, platform_key, coalesce(publication_method, '')
having count(*) > 1
order by workspace_id, item_id, platform_key, method_key;

-- 2. Existing non-null methods outside the supported platform + method pairs.
--    The migration adds publications_method_platform_check and would fail on
--    such rows.
select distinct platform_key, publication_method, count(*) as releases
from public.publications
where publication_method is not null
  and (platform_key, publication_method) not in (
    ('instagram', 'reels'), ('instagram', 'stories'), ('instagram', 'carousel'), ('instagram', 'post'),
    ('vk', 'clips'), ('vk', 'carousel'), ('vk', 'post'),
    ('tiktok', 'video'),
    ('telegram', 'post'),
    ('threads', 'post'),
    ('dzen', 'article'),
    ('youtube_shorts', 'short')
  )
group by platform_key, publication_method
order by platform_key, publication_method;

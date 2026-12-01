-- =============================================================================
-- Switched-on sections without any right (step 32.1, one-off repair)
-- The rights editor of 19.3 turned a section on with nothing but "view": the
-- worker saw the section and could do nothing in it ("Milestones 0 of 1"),
-- and the owner had to find the finer switches. Since 32.1 switching a
-- section on grants all of it. Here the sections that are on with no other
-- right become "all". Sections a worker has without a row (Tasks: their own,
-- Company: their branch, Connected apps) are left as they are: there "view"
-- alone is the intended default. Additive: rows inserted or set to allowed.
-- =============================================================================

with switched_on as (
  select g.owner_id, g.worker_id, g.section
  from public.worker_permission_grants g
  where g.action = 'view'
    and g.allowed
    and g.section in (
      'milestones', 'contacts', 'pipeline', 'cold_calling', 'calendar',
      'scheduler', 'finance', 'invoices'
    )
    and not exists (
      select 1 from public.worker_permission_grants o
      where o.worker_id = g.worker_id
        and o.section = g.section
        and o.action <> 'view'
        and o.allowed
    )
)
insert into public.worker_permission_grants (owner_id, worker_id, section, action, allowed)
select s.owner_id, s.worker_id, c.section, c.action, true
from switched_on s
join public.permission_catalog() c on c.section = s.section
on conflict (worker_id, section, action) do update
  set allowed = true, updated_at = now();

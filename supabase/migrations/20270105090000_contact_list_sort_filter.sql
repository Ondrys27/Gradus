-- =============================================================================
-- Contacts: sorting and filtering in the database (step 36.2)
--   * contact_list gains three columns at its end: table_name (sort by table),
--     answers (what the contact answered in its table: sort and filter by the
--     table's own fields, answers->>'<field id>') and owner_name (sort by owner).
--   * contact_owner_name(): the owner's name for members of the space only.
--   * contact_city_counts(): the cities that really are in a table, with counts
--     (the filter offers them); runs as the caller, so row policies decide.
-- Additive only: the view keeps every column it had, in the same order.
-- =============================================================================

create or replace function public.contact_owner_name(_space uuid, _owner uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select w.name
      from public.workers w
      where w.owner_id = _space and w.user_id = _owner
      limit 1
    ),
    (select nullif(p.display_name, '') from public.profiles p where p.id = _owner)
  )
  where public.is_workspace_member(_space, auth.uid());
$$;
revoke execute on function public.contact_owner_name(uuid, uuid) from public, anon;
grant execute on function public.contact_owner_name(uuid, uuid) to authenticated;

create or replace view public.contact_list
with (security_invoker = true)
as
select
  c.id,
  c.company_name,
  c.first_name,
  c.last_name,
  c.email,
  c.phone,
  c.phone_normalized,
  c.city,
  c.source,
  c.created_at,
  concat_ws(' ', c.company_name, c.first_name, c.last_name) as search_name,
  e.table_id,
  (
    select max(a.occurred_at)
    from public.contact_activities a
    where a.contact_id = c.id and a.occurred_at <= now()
  ) as last_contact_at,
  c.website,
  c.user_id,
  c.is_demo,
  c.email_source,
  coalesce(c.owner_id, c.created_by, c.user_id) as owner_id,
  coalesce(
    (
      select array_agg(ca.assignee_id order by ca.assigned_at, ca.assignee_id)
      from public.contact_assignees ca
      where ca.contact_id = c.id
    ),
    '{}'::uuid[]
  ) as assignee_ids,
  e.answers,
  t.name as table_name,
  public.contact_owner_name(c.user_id, coalesce(c.owner_id, c.created_by, c.user_id)) as owner_name
from public.contacts c
left join public.contact_table_entries e
  on e.contact_id = c.id and e.user_id = c.user_id
left join public.contact_tables t
  on t.id = e.table_id;

create or replace function public.contact_city_counts(_space uuid, _table uuid default null)
returns table (city text, contacts bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.city, count(*) as contacts
  from public.contact_list l
  where l.user_id = _space
    and l.city is not null
    and btrim(l.city) <> ''
    and (_table is null or l.table_id = _table)
  group by l.city
  order by count(*) desc, l.city
  limit 500;
$$;
revoke execute on function public.contact_city_counts(uuid, uuid) from public, anon;
grant execute on function public.contact_city_counts(uuid, uuid) to authenticated;

insert into public.analytics_event_catalog (event, section, active) values
  ('contact_view_changed', 'contacts', true)
on conflict (event) do nothing;

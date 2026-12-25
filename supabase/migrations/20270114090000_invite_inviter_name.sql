-- 37.4: the invite names who invites by a real name. owner_name is now the
-- display name, else @username (every account has one), so the invitee never
-- reads "Somebody" for a person who exists. Same signature, create or replace.

create or replace function public.my_worker_invites(_user uuid default null)
returns table (
  invite_id uuid,
  space_id uuid,
  company_name text,
  logo_url text,
  owner_name text,
  job_title text,
  grants jsonb,
  rewards jsonb,
  expires_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    i.id,
    i.owner_id,
    coalesce(p.company_name, ip.name),
    p.company_logo_url,
    coalesce(nullif(btrim(p.display_name), ''), case when p.username is null or p.username = '' then null else '@' || p.username end),
    w.job_title,
    coalesce((
      select jsonb_agg(jsonb_build_object('section', g.section, 'action', g.action, 'allowed', g.allowed)
                       order by g.section, g.action)
      from public.worker_permission_grants g
      where g.worker_id = w.id
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', r.kind, 'definition', r.definition, 'currency', rp.currency,
               'names', coalesce((
                 select jsonb_object_agg(n.id, n.name)
                 from (
                   select t.id::text as id, t.name from public.contact_tables t where t.user_id = i.owner_id
                   union all
                   select s.id::text, s.name from public.pipeline_stages s where s.user_id = i.owner_id
                 ) n
                 where (r.definition -> 'event' -> 'from' -> 'ids') ? n.id
                    or (r.definition -> 'event' -> 'to' -> 'ids') ? n.id
               ), '{}'::jsonb))
             order by r.position, r.created_at)
      from public.reward_plan_rules r
      join public.reward_plans rp on rp.id = r.plan_id
      where rp.worker_id = w.id and r.active
    ), '[]'::jsonb),
    i.expires_at,
    i.created_at
  from public.worker_invites i
  join public.workers w on w.id = i.worker_id and w.owner_id = i.owner_id
  left join public.profiles p on p.id = i.owner_id
  left join public.invoice_profiles ip on ip.user_id = i.owner_id
  where i.invitee_id = coalesce(auth.uid(), _user)
    and i.accepted_at is null
    and i.declined_at is null
    and i.replaced_at is null
    and i.expires_at > now()
    and w.status = 'invited'
    and w.user_id is null
  order by i.created_at desc
  limit 20;
$$;

revoke execute on function public.my_worker_invites(uuid) from public, anon;
grant execute on function public.my_worker_invites(uuid) to authenticated, service_role;

-- A person's name in a space: the worker record's, else the profile's display
-- name, else @username. Every notification label (notes, calendar, bookings,
-- tasks, deals) reads it, so "Someone" stays only when nothing is known.
create or replace function public.space_person_name(_space uuid, _user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(btrim(w.name), '') from public.workers w
     where w.owner_id = _space and w.user_id = _user
     order by (w.status = 'active') desc, w.created_at desc limit 1),
    (select nullif(btrim(p.display_name), '') from public.profiles p where p.id = _user),
    (select '@' || nullif(btrim(p.username), '') from public.profiles p where p.id = _user),
    ''
  );
$$;
revoke execute on function public.space_person_name(uuid, uuid) from public, anon, authenticated;

-- Names of members of one space for the e-mail (server only); the owner's row
-- falls back to @username like the rest.
create or replace function public.chat_member_names(_owner uuid, _members uuid[])
returns table (member uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select _owner, coalesce(nullif(btrim(p.display_name), ''), '@' || nullif(btrim(p.username), ''))
  from public.profiles p
  where p.id = _owner and _owner = any (_members)
  union all
  select w.id, w.name from public.workers w
  where w.owner_id = _owner and w.id = any (_members);
$$;
revoke execute on function public.chat_member_names(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.chat_member_names(uuid, uuid[]) to service_role;

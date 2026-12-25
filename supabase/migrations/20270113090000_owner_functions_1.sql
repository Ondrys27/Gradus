-- 37.3 (1/4): the owner check of membership and access functions through
-- is_space_owner() / owned_spaces() instead of auth.uid() (path B of
-- docs/vic-firem.md, step 3). Same signature, return type, security and
-- search path; the actor stays auth.uid(). Today the helpers are exactly the
-- old comparison, so nothing changes (owner-equivalence.test.ts).

-- has_section_access
CREATE OR REPLACE FUNCTION public.has_section_access(_owner uuid, _section text, _level text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null
    and _owner is not null
    and (
      public.is_space_owner(_owner)
      or (
        _section in ('milestones', 'contacts', 'pipeline', 'cold_calling', 'calendar', 'finance')
        and _level in ('view', 'edit')
        and exists (
          select 1
          from public.memberships m
          join public.worker_permissions p on p.worker_id = m.worker_id
          where m.space_id = _owner
            and m.user_id = auth.uid()
            and m.role = 'worker'
            and m.status = 'active'
            and p.section::text = _section
            and case when _level = 'edit' then p.can_edit else p.can_view end
        )
      )
    ),
    false
  );
$function$;

-- has_permission
CREATE OR REPLACE FUNCTION public.has_permission(_owner uuid, _section text, _action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null
    and _owner is not null
    and public.permission_action_valid(_section, _action)
    and (
      public.is_space_owner(_owner)
      or exists (
        select 1 from public.memberships m
        where m.space_id = _owner
          and m.user_id = auth.uid()
          and m.role = 'worker'
          and m.status = 'active'
          and public.worker_grant(m.worker_id, _section, 'view')
          and public.worker_grant(m.worker_id, _section, _action)
      )
    ),
    false
  );
$function$;

-- is_space_member
CREATE OR REPLACE FUNCTION public.is_space_member(_space uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null
    and _space is not null
    and (
      public.is_space_owner(_space)
      or exists (
        select 1 from public.memberships m
        where m.user_id = auth.uid()
          and m.space_id = _space
          and m.role = 'worker'
          and m.status = 'active'
      )
    ),
    false
  );
$function$;

-- is_workspace_member
CREATE OR REPLACE FUNCTION public.is_workspace_member(_owner uuid, _user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    _owner is not null
    and _user is not null
    and (auth.uid() is null or public.is_space_owner(_owner) or public.is_space_member(_owner))
    and (
      _user = _owner
      or exists (
        select 1 from public.memberships m
        where m.space_id = _owner and m.user_id = _user and m.role = 'worker' and m.status = 'active'
      )
    ),
    false
  );
$function$;

-- member_spaces
CREATE OR REPLACE FUNCTION public.member_spaces()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when auth.uid() is null then '{}'::uuid[] else array(
    select unnest(public.owned_spaces())
    union all
    select m.space_id from public.memberships m
    where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
  ) end;
$function$;

-- section_spaces
CREATE OR REPLACE FUNCTION public.section_spaces(_section text, _level text)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when auth.uid() is null then '{}'::uuid[] else array(
    select unnest(public.owned_spaces())
    union all
    select m.space_id
    from public.memberships m
    join public.worker_permissions p on p.worker_id = m.worker_id
    where m.user_id = auth.uid()
      and m.role = 'worker'
      and m.status = 'active'
      and _section in ('milestones', 'contacts', 'pipeline', 'cold_calling', 'calendar', 'finance')
      and _level in ('view', 'edit')
      and p.section::text = _section
      and case when _level = 'edit' then p.can_edit else p.can_view end
  ) end;
$function$;

-- permitted_spaces
CREATE OR REPLACE FUNCTION public.permitted_spaces(_section text, _action text)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when auth.uid() is null or not public.permission_action_valid(_section, _action) then '{}'::uuid[]
    else array(
      select unnest(public.owned_spaces())
      union all
      select m.space_id
      from public.memberships m
      where m.user_id = auth.uid()
        and m.role = 'worker'
        and m.status = 'active'
        and public.worker_grant(m.worker_id, _section, 'view')
        and public.worker_grant(m.worker_id, _section, _action)
    )
  end;
$function$;

-- default_space_id
CREATE OR REPLACE FUNCTION public.default_space_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (
      select m.space_id from public.memberships m
      where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
      order by m.joined_at nulls last, m.created_at, m.space_id
      limit 1
    ),
    (public.owned_spaces())[1]
  );
$function$;

-- my_spaces
CREATE OR REPLACE FUNCTION public.my_spaces()
 RETURNS TABLE(space_id uuid, role text, worker_id uuid, company_name text, logo_url text, owner_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.space_id, s.role, s.worker_id, s.company_name, s.logo_url, s.owner_name
  from (
    select
      p.id as space_id,
      'owner'::text as role,
      null::uuid as worker_id,
      coalesce(p.company_name, ip.name) as company_name,
      p.company_logo_url as logo_url,
      p.display_name as owner_name,
      0 as rank
    from public.profiles p
    left join public.invoice_profiles ip on ip.user_id = p.id
    where p.id = any (public.owned_spaces())
    union all
    select
      m.space_id,
      'worker',
      m.worker_id,
      coalesce(p.company_name, ip.name),
      p.company_logo_url,
      p.display_name,
      1
    from public.memberships m
    join public.workers w on w.id = m.worker_id and w.status = 'active'
    left join public.profiles p on p.id = m.space_id
    left join public.invoice_profiles ip on ip.user_id = m.space_id
    where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
  ) s
  order by s.rank, lower(coalesce(s.company_name, s.owner_name, '')), s.space_id
  limit 50;
$function$;

-- presence_people
CREATE OR REPLACE FUNCTION public.presence_people()
 RETURNS TABLE(space_id uuid, user_id uuid, last_seen_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with spaces as (
    select unnest(public.owned_spaces()) as space_id
    union
    select m.space_id
    from public.memberships m
    where m.user_id = auth.uid()
      and m.role = 'worker'
      and m.status = 'active'
  ),
  people as (
    select s.space_id, s.space_id as user_id
    from spaces s
    union
    select m.space_id, m.user_id
    from public.memberships m
    join spaces s on s.space_id = m.space_id
    join public.workers w
      on w.id = m.worker_id and w.owner_id = m.space_id and w.user_id = m.user_id and w.status = 'active'
    where m.role = 'worker'
      and m.status = 'active'
  )
  select p.space_id, p.user_id, ls.last_seen_at
  from people p
  left join public.presence_last_seen ls on ls.user_id = p.user_id
  where public.presence_shown(auth.uid())
    and public.presence_shown(p.user_id)
  order by p.space_id, p.user_id
  limit 2000;
$function$;

-- current_plan
CREATE OR REPLACE FUNCTION public.current_plan(_user_id uuid)
 RETURNS TABLE(plan_key text, status text, trial_ends_at timestamp with time zone, read_only boolean, daily_generation_limit integer, monthly_generation_limit integer, ai_calls_limit integer, file_uploads_limit integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _sub public.subscriptions%rowtype;
  _plan public.plans%rowtype;
  _catalog jsonb;
  _expired boolean;
  _read_only boolean;
begin
  if auth.uid() is not null
     and public.is_space_owner(_user_id) is not true
     and _user_id is distinct from public.current_workspace_id() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into _sub from public.subscriptions s where s.user_id = _user_id;
  if found then
    select * into _plan from public.plans p where p.key = _sub.plan_key;
  end if;
  if _plan.key is null then
    select * into _plan from public.plans p where p.is_default limit 1;
  end if;
  _catalog := public.published_plan(_plan.key) -> 'limits';

  _expired := public.subscription_expired(
    _sub.status, _sub.trial_ends_at, _sub.current_period_end, coalesce(_sub.cancel_at_period_end, false));
  _read_only := _expired or public.workspace_over_limit(_user_id);

  return query select
    _plan.key,
    case when _expired then 'expired' else coalesce(_sub.status::text, 'active') end,
    _sub.trial_ends_at,
    _read_only,
    case when _read_only then 0
      else coalesce((_catalog ->> 'daily_contacts')::integer, _plan.daily_generation_limit, 0) end,
    case when _read_only then 0
      else coalesce((_catalog ->> 'monthly_contacts')::integer, _plan.monthly_generation_limit, 0) end,
    case when _read_only then 0
      else coalesce((_catalog ->> 'ai_calls')::integer, _plan.ai_calls_limit, 0) end,
    case when _read_only then 0
      else coalesce((_catalog ->> 'ai_files')::integer, _plan.file_uploads_limit, 0) end;
end;
$function$;

-- user_today
CREATE OR REPLACE FUNCTION public.user_today(_user_id uuid)
 RETURNS date
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (now() at time zone coalesce(
    (
      select s.timezone from public.user_settings s
      where s.user_id = _user_id
        and (auth.uid() is null or public.is_space_owner(_user_id) or _user_id = public.current_workspace_id())
    ),
    'Europe/Prague'
  ))::date;
$function$;

-- chat_member_token
CREATE OR REPLACE FUNCTION public.chat_member_token(_owner uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when auth.uid() is null or _owner is null then null
    when public.is_space_owner(_owner) then _owner
    else (
      select w.id from public.workers w
      where w.owner_id = _owner and w.user_id = auth.uid() and w.status = 'active'
      order by w.created_at
      limit 1
    )
  end;
$function$;

-- mcp_space_open
CREATE OR REPLACE FUNCTION public.mcp_space_open(_space uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null
    and _space is not null
    and (
      public.is_space_owner(_space)
      or (
        exists (
          select 1 from public.workers w
          where w.owner_id = _space
            and w.user_id = auth.uid()
            and w.status = 'active'
            and public.worker_grant(w.id, 'integrations', 'view')
            and public.worker_grant(w.id, 'integrations', 'mcp')
        )
        and coalesce(
          (select s.enabled from public.mcp_space_settings s where s.space_id = _space),
          true
        )
      )
    )
    and public.plan_allows_mcp(_space),
    false
  );
$function$;

-- worker_seats
CREATE OR REPLACE FUNCTION public.worker_seats(_owner uuid)
 RETURNS TABLE(worker_id uuid, status worker_status, own_plan boolean, declined boolean, pending_account boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is not null and public.is_space_owner(_owner) is not true then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select
    w.id,
    w.status,
    w.status = 'active' and w.user_id is not null and public.account_has_own_plan(w.user_id),
    w.status = 'inactive' and w.user_id is null and exists (
      select 1 from public.worker_invites i where i.worker_id = w.id and i.declined_at is not null
    ),
    w.status = 'invited' and exists (
      select 1 from public.worker_invites i
      where i.worker_id = w.id and i.invitee_id is not null
        and i.accepted_at is null and i.declined_at is null and i.expires_at > now()
    )
  from public.workers w
  where w.owner_id = _owner
  order by w.created_at, w.id
  limit 2000;
end;
$function$;

-- dashboard_context
CREATE OR REPLACE FUNCTION public.dashboard_context(_space uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _worker uuid;
  _row record;
  _allowed text[];
  _group_name text;
begin
  if _uid is null or _space is null or not (_space = any (public.member_spaces())) then
    return null;
  end if;
  if public.is_space_owner(_space) then
    return jsonb_build_object('source', null, 'items', null, 'updated_at', null, 'allowed', null);
  end if;

  select m.worker_id into _worker from public.memberships m
  where m.user_id = _uid and m.space_id = _space and m.role = 'worker' and m.status = 'active'
  limit 1;
  if _worker is null then
    return null;
  end if;

  select w.widgets into _allowed from public.worker_dashboard_widgets w
  where w.worker_id = _worker and w.owner_id = _space;

  select d.target, d.items, d.updated_at into _row from public.dashboard_defaults d
  where d.space_id = _space and d.target = 'worker' and d.worker_id = _worker;

  if _row is null then
    select d.target, d.items, d.updated_at, g.name as group_name into _row
    from public.dashboard_defaults d
    join public.worker_groups g on g.id = d.group_id and g.owner_id = _space
    join public.worker_group_members gm on gm.group_id = g.id and gm.worker_id = _worker
    where d.space_id = _space and d.target = 'group'
    order by g.position, lower(g.name), g.id
    limit 1;
    if _row is not null then
      _group_name := _row.group_name;
    end if;
  end if;

  if _row is null then
    select d.target, d.items, d.updated_at into _row from public.dashboard_defaults d
    where d.space_id = _space and d.target = 'space';
  end if;

  return jsonb_build_object(
    'source', case when _row is null then null else _row.target end,
    'group_name', _group_name,
    'items', case when _row is null then null else _row.items end,
    'updated_at', case when _row is null then null else _row.updated_at end,
    'allowed', case when _allowed is null then null else to_jsonb(_allowed) end
  );
end;
$function$;

-- tutorial_worker_space
CREATE OR REPLACE FUNCTION public.tutorial_worker_space()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _space uuid := public.current_workspace_id();
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if _space is null or public.is_space_owner(_space) or not exists (
    select 1 from public.memberships m
    where m.user_id = _uid and m.space_id = _space and m.role = 'worker' and m.status = 'active'
  ) then
    raise exception 'tutorial_worker_only' using errcode = 'insufficient_privilege';
  end if;
  return _space;
end;
$function$;

-- section_access_request
CREATE OR REPLACE FUNCTION public.section_access_request(_section text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _space uuid := public.current_workspace_id();
  _worker uuid;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if _space is null or public.is_space_owner(_space)
     or _section not in (
       'milestones', 'contacts', 'pipeline', 'tasks', 'cold_calling', 'calendar',
       'scheduler', 'finance', 'invoices', 'company'
     ) then
    raise exception 'access_request_target' using errcode = 'P0001';
  end if;
  select w.id into _worker from public.workers w
  where w.owner_id = _space and w.user_id = _uid and w.status = 'active';
  if _worker is null then
    raise exception 'access_request_target' using errcode = 'P0001';
  end if;
  if public.worker_grant(_worker, _section, 'view') then
    return false;
  end if;
  if exists (
    select 1 from public.account_notifications n
    where n.user_id = _space and n.kind = 'access_requested'
      and n.worker_id = _worker and n.section = _section
      and n.created_at > now() - interval '1 day'
  ) then
    return false;
  end if;
  insert into public.account_notifications (user_id, kind, worker_id, space_id, actor_id, section)
  values (_space, 'access_requested', _worker, _space, _uid, _section);
  return true;
end;
$function$;

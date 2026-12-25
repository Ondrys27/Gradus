-- 37.3 (2/4): the owner check of contacts, deals, crm tasks, calendar,
-- activity and search through is_space_owner() / owned_spaces() (path B of
-- docs/vic-firem.md, step 3). Same signature, return type, security and
-- search path; the actor stays auth.uid().

-- activity_masked
CREATE OR REPLACE FUNCTION public.activity_masked(_space uuid, _kind text, _summary jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _sees boolean;
  _amounts boolean;
  _out jsonb := _summary;
begin
  if public.is_space_owner(_space) then
    return _summary;
  end if;
  _sees := case _kind
    when 'deal' then public.has_permission(_space, 'pipeline', 'view')
    when 'contact' then public.has_permission(_space, 'contacts', 'view')
      or public.has_permission(_space, 'cold_calling', 'view')
    when 'crm_task' then public.has_permission(_space, 'tasks', 'view')
    when 'task' then public.has_permission(_space, 'milestones', 'view')
    when 'milestone' then public.has_permission(_space, 'milestones', 'view')
    when 'event' then public.has_permission(_space, 'calendar', 'view')
    when 'invoice' then public.has_permission(_space, 'invoices', 'view')
    when 'transaction' then public.has_permission(_space, 'finance', 'view')
    else false
  end;
  _amounts := case _kind
    when 'deal' then public.has_permission(_space, 'pipeline', 'see_amounts')
    when 'invoice' then public.has_permission(_space, 'invoices', 'view')
    when 'transaction' then public.has_permission(_space, 'finance', 'view')
    else true
  end;
  if not _sees then
    _out := _out - 'title' - 'customer' - 'stage' - 'from' - 'table';
  end if;
  if not (_sees and _amounts) then
    _out := _out - 'amount' - 'currency';
  end if;
  return _out;
end;
$function$;

-- activity_masked_scope
CREATE OR REPLACE FUNCTION public.activity_masked_scope(_space uuid, _kind text, _object uuid, _summary jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _out jsonb := public.activity_masked(_space, _kind, _summary);
  _hide boolean := false;
  _created_by uuid;
  _deal public.deals;
  _own boolean;
begin
  if auth.uid() is null or public.is_space_owner(_space) or _object is null then
    return _out;
  end if;
  _own := _space = any (public.scope_own_contact_spaces());
  if _kind = 'contact' and (_space = any (public.scope_contact_spaces()) or _own) then
    select c.created_by into _created_by from public.contacts c where c.id = _object;
    _hide := (
        _space = any (public.scope_contact_spaces())
        and not public.contact_in_scope(_object, _created_by, public.scope_contact_tables())
      )
      or (_own and not public.contact_is_mine(_object));
  elsif _kind = 'deal'
    and (
      _space = any (public.scope_stage_spaces())
      or _own
      or not public.has_permission(_space, 'pipeline', 'view_all')
    )
  then
    select * into _deal from public.deals d where d.id = _object;
    _hide := _deal.id is null
      or not public.scope_deal_visible(_deal.id, _deal.user_id, _deal.assignee_id, _deal.stage_id);
  end if;
  if _hide then
    _out := _out - 'title' - 'customer' - 'stage' - 'from' - 'table' - 'amount' - 'currency';
  end if;
  return _out;
end;
$function$;

-- activity_visible_actors
CREATE OR REPLACE FUNCTION public.activity_visible_actors(_space uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _actors uuid[];
begin
  if _uid is null or _space is null then
    return array[]::uuid[];
  end if;
  if public.is_space_owner(_space) then
    return null;
  end if;
  if not public.is_space_member(_space) then
    return array[]::uuid[];
  end if;
  select coalesce(array_agg(w.user_id) filter (where w.user_id is not null), array[]::uuid[])
    into _actors
  from public.workers w
  where w.id in (select v.id from public.company_visible_worker_ids_in(_space) v (id));
  if public.has_permission(_space, 'company', 'view_all') then
    _actors := _actors || _space;
  end if;
  -- Always one's own steps.
  if not (_uid = any (_actors)) then
    _actors := _actors || _uid;
  end if;
  return _actors;
end;
$function$;

-- calendar_event_people
CREATE OR REPLACE FUNCTION public.calendar_event_people(_event uuid)
 RETURNS TABLE(user_id uuid, name text, avatar_url text, status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select a.user_id, coalesce(m.name, public.space_person_name(a.space_id, a.user_id)), m.avatar_url, a.status
  from public.calendar_event_attendees a
  left join lateral (
    select x.name, x.avatar_url from public.active_members(a.space_id) x where x.user_id = a.user_id
  ) m on true
  where a.event_id = _event
    and public.is_space_member(a.space_id)
    and (
      exists (select 1 from public.calendar_event_attendees me
              where me.event_id = _event and me.user_id = auth.uid())
      or exists (
        select 1 from public.calendar_events e
        where e.id = _event
          and (coalesce(e.calendar_owner_id, e.actor_id, e.user_id) = auth.uid()
               or e.actor_id = auth.uid()
               or (not public.calendar_event_is_private(e.id, e.private, e.source)
                   and (public.is_space_owner(e.user_id)
                        or e.user_id = any (public.permitted_spaces('calendar', 'view_all'))))))
    )
  order by lower(coalesce(m.name, ''))
  limit 31;
$function$;

-- calendar_meeting_create
CREATE OR REPLACE FUNCTION public.calendar_meeting_create(_space uuid, _title text, _starts timestamp with time zone, _ends timestamp with time zone, _attendees uuid[], _description text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _title_clean text := btrim(coalesce(_title, ''));
  _people uuid[];
  _id uuid;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not public.is_space_member(_space)
    or not (public.is_space_owner(_space) or _space = any (public.permitted_spaces('calendar', 'create'))) then
    raise exception 'calendar_meeting_denied' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct p), '{}') into _people
  from unnest(coalesce(_attendees, '{}')) p
  where p is not null and p <> _uid;
  if char_length(_title_clean) not between 1 and 120
    or _starts is null or _ends is null or _ends <= _starts or _ends > _starts + interval '1 day'
    or cardinality(_people) not between 1 and 30
    or char_length(coalesce(_description, '')) > 2000
    or exists (select 1 from unnest(_people) p where not public.space_member_of(_space, p)) then
    raise exception 'calendar_meeting_invalid' using errcode = 'P0001';
  end if;

  -- Every invitation rings a bell and fills a calendar: 300 people a day.
  perform pg_advisory_xact_lock(hashtext('calendar_meeting:' || _uid::text));
  if (
    select count(*) from public.calendar_event_attendees a
    where a.invited_by = _uid and a.created_at > now() - interval '1 day'
  ) + cardinality(_people) > 300 then
    raise exception 'calendar_meeting_limit' using errcode = 'P0001';
  end if;

  insert into public.calendar_events (
    user_id, actor_id, calendar_owner_id, title, kind, starts_at, ends_at, all_day, description, source)
  values (
    _space, _uid, _uid, _title_clean, 'meeting', _starts, _ends, false,
    nullif(btrim(coalesce(_description, '')), ''), 'manual')
  returning id into _id;

  insert into public.calendar_event_attendees (event_id, space_id, user_id, invited_by)
  select _id, _space, p, _uid from unnest(_people) p;
  insert into public.account_notifications (user_id, kind, space_id, actor_id, event_id)
  select p, 'calendar_invite', _space, _uid, _id from unnest(_people) p;
  return _id;
end;
$function$;

-- calendar_my_shares
CREATE OR REPLACE FUNCTION public.calendar_my_shares(_space uuid)
 RETURNS TABLE(entry text, share_id uuid, target_kind text, target_user_id uuid, group_id uuid, name text, avatar_url text, member_count integer, level text, calendars text[], updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with people as (
    select a.user_id, a.name, a.avatar_url from public.active_members(_space) a
  )
  select 'auto'::text, null::uuid, 'member'::text, _space, null::uuid,
    (select p.name from people p where p.user_id = _space),
    (select p.avatar_url from people p where p.user_id = _space),
    null::integer, 'busy'::text,
    array(select s.key from public.calendar_person_sources(auth.uid()) s),
    null::timestamptz
  where auth.uid() is not null and not public.is_space_owner(_space)
    and public.is_space_member(_space)
    and coalesce(
      (select us.calendar_owner_sees_busy from public.user_settings us where us.user_id = _space), true)
  union all
  select 'share', s.id, s.target_kind, s.target_user_id, s.group_id,
    case s.target_kind
      when 'member' then (select p.name from people p where p.user_id = s.target_user_id)
      when 'group' then (select g.name from public.worker_groups g where g.id = s.group_id)
    end,
    case when s.target_kind = 'member'
      then (select p.avatar_url from people p where p.user_id = s.target_user_id) end,
    case when s.target_kind = 'group' then (
      select count(*) from public.worker_group_members gm
      join public.workers w on w.id = gm.worker_id and w.status = 'active' and w.user_id is not null
      where gm.group_id = s.group_id)::integer end,
    s.level, s.calendars, s.updated_at
  from public.calendar_shares s
  where s.space_id = _space and s.user_id = auth.uid()
    and public.is_space_member(_space)
    -- Shares to people who no longer work there are left out.
    and (s.target_kind <> 'member' or exists (select 1 from people p where p.user_id = s.target_user_id));
$function$;

-- contact_email_lookups_enqueue
CREATE OR REPLACE FUNCTION public.contact_email_lookups_enqueue(_space uuid, _contact_ids uuid[], _origin text)
 RETURNS TABLE(batch_id uuid, queued integer, skipped integer, limited integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _me uuid := auth.uid();
  _batch uuid := gen_random_uuid();
  _limit integer;
  _used integer;
  _tz text;
  _month_start timestamptz;
  _ids uuid[];
  _eligible integer;
  _queued integer := 0;
begin
  if _me is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if _origin is null or _origin not in ('generate', 'manual', 'bulk') then
    raise exception 'invalid_origin' using errcode = '22023';
  end if;
  if _contact_ids is null or cardinality(_contact_ids) = 0 then
    return query select _batch, 0, 0, 0;
    return;
  end if;
  if cardinality(_contact_ids) > 500 then
    raise exception 'too_many' using errcode = '22023';
  end if;
  if not (
    public.is_space_owner(_space)
    or _space = any (public.permitted_spaces('contacts', 'update'))
    or _space = any (public.permitted_spaces('cold_calling', 'call'))
    or (_origin = 'generate' and _space = any (public.permitted_spaces('contacts', 'generate')))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select array_agg(c.id order by array_position(_contact_ids, c.id))
  into _ids
  from public.contacts c
  where c.user_id = _space
    and c.id = any (_contact_ids)
    and c.deleted_at is null
    and not c.is_demo
    and nullif(btrim(coalesce(c.email, '')), '') is null
    and public.contact_email_host(c.website) is not null
    and not exists (
      select 1 from public.contact_email_lookups l
      where l.contact_id = c.id and l.status in ('queued', 'running')
    );
  _eligible := coalesce(cardinality(_ids), 0);

  _limit := public.contact_email_lookups_limit_of(_space);
  if _limit is not null and _eligible > 0 then
    select coalesce(s.timezone, 'UTC') into _tz from public.user_settings s where s.user_id = _space;
    _tz := coalesce(_tz, 'UTC');
    _month_start := date_trunc('month', now() at time zone _tz) at time zone _tz;
    select count(*)::integer into _used
    from public.contact_email_lookups l
    where l.user_id = _space and l.created_at >= _month_start;
    _ids := _ids[1:greatest(least(_eligible, _limit - _used), 0)];
  end if;

  if coalesce(cardinality(_ids), 0) > 0 then
    insert into public.contact_email_lookups
      (user_id, contact_id, batch_id, origin, requested_by, website, host)
    select c.user_id, c.id, _batch, _origin, _me, left(btrim(c.website), 2000),
      left(public.contact_email_host(c.website), 253)
    from public.contacts c
    where c.id = any (_ids) and c.user_id = _space
    on conflict do nothing;
    get diagnostics _queued = row_count;
  end if;

  return query select
    _batch,
    _queued,
    cardinality(_contact_ids) - _eligible,
    _eligible - coalesce(cardinality(_ids), 0);
end;
$function$;

-- contact_email_lookups_scope_own
CREATE OR REPLACE FUNCTION public.contact_email_lookups_scope_own()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is not null
     and not public.is_space_owner(new.user_id)
     and new.user_id = any (public.scope_own_contact_spaces())
     and not public.contact_is_mine(new.contact_id) then
    return null;
  end if;
  return new;
end;
$function$;

-- contact_table_entries_scope_guard
CREATE OR REPLACE FUNCTION public.contact_table_entries_scope_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _contact_tables uuid[];
  _move_tables uuid[];
  _found boolean := false;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null or public.is_space_owner(new.user_id) then
    return new;
  end if;
  -- 36.1: a contact the worker does not see stays where it is.
  if new.user_id = any (public.scope_own_contact_spaces())
     and not public.contact_is_mine(old.contact_id) then
    raise exception 'contact_scope_denied' using errcode = '42501';
  end if;
  select s.contact_tables, s.move_tables, true
  into _contact_tables, _move_tables, _found
  from public.memberships m
  join public.worker_data_scopes s on s.worker_id = m.worker_id
  where m.user_id = auth.uid() and m.space_id = new.user_id
    and m.role = 'worker' and m.status = 'active';
  if not coalesce(_found, false) then
    return new;
  end if;
  if _contact_tables is not null and not (old.table_id = any (_contact_tables)) then
    raise exception 'contact_scope_denied' using errcode = '42501';
  end if;
  if new.table_id is distinct from old.table_id
     and _move_tables is not null
     and not (new.table_id = any (_move_tables)) then
    raise exception 'contact_move_denied' using errcode = '42501';
  end if;
  return new;
end;
$function$;

-- contacts_assign
CREATE OR REPLACE FUNCTION public.contacts_assign(_space uuid, _contacts uuid[], _people uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _person uuid;
  _added integer;
  _total integer := 0;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if public.is_space_owner(_space) is not true then
    raise exception 'contact_assign_denied' using errcode = '42501';
  end if;
  if coalesce(cardinality(_contacts), 0) = 0 or coalesce(cardinality(_people), 0) = 0 then
    return 0;
  end if;
  if cardinality(_contacts) > 5000 or cardinality(_people) > 20 then
    raise exception 'contact_assign_too_many' using errcode = 'P0001';
  end if;
  for _person in select distinct p from unnest(_people) p loop
    if not public.contact_person_ok(_space, _person) then
      raise exception 'contact_person_not_member' using errcode = 'P0001';
    end if;
  end loop;
  for _person in select distinct p from unnest(_people) p loop
    insert into public.contact_assignees (contact_id, assignee_id, user_id, assigned_by)
    select c.id, _person, _space, _uid
    from public.contacts c
    where c.user_id = _space and c.id = any (_contacts) and c.deleted_at is null
    on conflict (contact_id, assignee_id) do nothing;
    get diagnostics _added = row_count;
    _total := _total + _added;
    perform public.contacts_assigned_notify(_space, _person, _added, _uid);
  end loop;
  return _total;
end;
$function$;

-- contacts_assign_next
CREATE OR REPLACE FUNCTION public.contacts_assign_next(_space uuid, _person uuid, _table uuid, _count integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if public.is_space_owner(_space) is not true then
    raise exception 'contact_assign_denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.contact_tables t where t.id = _table and t.user_id = _space) then
    raise exception 'contact_table_not_found' using errcode = 'P0001';
  end if;
  return public.contacts_assign(
    _space,
    array(
      select public.contacts_filter_ids(_space, _table, null, null, true, least(greatest(coalesce(_count, 0), 1), 500))
    ),
    array[_person]
  );
end;
$function$;

-- contacts_import
CREATE OR REPLACE FUNCTION public.contacts_import(_space uuid, _rows jsonb, _table uuid DEFAULT NULL::uuid, _owner uuid DEFAULT NULL::uuid, _assignees uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _is_owner boolean;
  _target uuid;
  _person uuid;
  _row jsonb;
  _index integer := 0;
  _company text;
  _first text;
  _last text;
  _email text;
  _phone text;
  _phone_key text;
  _address text;
  _tags text[];
  _id uuid;
  _ids uuid[] := '{}';
  _created integer := 0;
  _duplicates integer := 0;
  _failed integer := 0;
  _errors jsonb := '[]'::jsonb;
  _added integer;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if _space is null
     or not (public.is_space_owner(_space) or _space = any (public.permitted_spaces('contacts', 'create'))) then
    raise exception 'contact_import_denied' using errcode = '42501';
  end if;
  if jsonb_typeof(_rows) is distinct from 'array' then
    raise exception 'invalid_rows' using errcode = 'P0001';
  end if;
  if jsonb_array_length(_rows) > 500 then
    raise exception 'contact_import_too_many' using errcode = 'P0001';
  end if;
  if public.workspace_read_only(_space) then
    raise exception 'read_only' using errcode = 'P0001', hint = 'The trial has ended.';
  end if;
  _is_owner := public.is_space_owner(_space);
  if not _is_owner
     and ((_owner is not null and _owner <> _uid) or coalesce(cardinality(_assignees), 0) > 0) then
    raise exception 'contact_assign_denied' using errcode = '42501';
  end if;
  _owner := coalesce(_owner, _uid);
  if not public.contact_person_ok(_space, _owner) then
    raise exception 'contact_person_not_member' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(_assignees), 0) > 20 then
    raise exception 'contact_assign_too_many' using errcode = 'P0001';
  end if;
  foreach _person in array coalesce(_assignees, '{}'::uuid[]) loop
    if not public.contact_person_ok(_space, _person) then
      raise exception 'contact_person_not_member' using errcode = 'P0001';
    end if;
  end loop;

  if _table is null then
    select t.id into _target from public.contact_tables t
    where t.user_id = _space and t.system_key = 'unreached';
  else
    select t.id into _target from public.contact_tables t
    where t.id = _table and t.user_id = _space;
    if _target is null then
      raise exception 'contact_table_not_found' using errcode = 'P0001';
    end if;
  end if;
  -- A worker who sees only some tables imports into one of them (32.1).
  if not _is_owner
     and _space = any (public.scope_contact_spaces())
     and not (_target = any (public.scope_contact_tables())) then
    raise exception 'contact_scope_denied' using errcode = '42501';
  end if;

  perform set_config('gradus.place_table', coalesce(_target::text, ''), true);
  for _row in select value from jsonb_array_elements(_rows) loop
    _index := _index + 1;
    if jsonb_typeof(_row) is distinct from 'object' then
      _failed := _failed + 1;
      _errors := _errors || jsonb_build_object('row', _index, 'code', 'invalid');
      continue;
    end if;
    _company := nullif(btrim(_row ->> 'company_name'), '');
    _first := nullif(btrim(_row ->> 'first_name'), '');
    _last := nullif(btrim(_row ->> 'last_name'), '');
    _email := nullif(lower(btrim(_row ->> 'email')), '');
    _phone := nullif(btrim(_row ->> 'phone'), '');
    _address := nullif(btrim(_row ->> 'address'), '');
    if _company is null and _first is null and _last is null then
      _failed := _failed + 1;
      _errors := _errors || jsonb_build_object('row', _index, 'code', 'noName');
      continue;
    end if;
    _phone_key := public.normalize_phone(_phone);
    if exists (
      select 1 from public.contacts c
      where c.user_id = _space
        and c.deleted_at is null
        and (
          (_phone_key is not null and char_length(_phone_key) >= 6 and c.phone_normalized = _phone_key)
          or (_email is not null and lower(c.email) = _email)
          or (
            _company is not null and _address is not null
            and lower(c.company_name) = lower(_company)
            and lower(c.address) = lower(_address)
          )
        )
    ) then
      _duplicates := _duplicates + 1;
      continue;
    end if;
    _tags := case
      when jsonb_typeof(_row -> 'tags') = 'array' then array(
        select left(btrim(t), 40)
        from jsonb_array_elements_text(_row -> 'tags') as t
        where nullif(btrim(t), '') is not null
        limit 20
      )
      else '{}'::text[]
    end;
    begin
      insert into public.contacts (
        user_id, created_by, owner_id, source, company_name, first_name, last_name,
        email, phone, website, address, city, postal_code, notes, tags
      )
      values (
        _space, _uid, _owner, 'import', left(_company, 120), left(_first, 120), left(_last, 120),
        left(_email, 254), left(_phone, 40),
        left(nullif(btrim(_row ->> 'website'), ''), 300),
        left(_address, 300),
        left(nullif(btrim(_row ->> 'city'), ''), 120),
        left(nullif(btrim(_row ->> 'postal_code'), ''), 20),
        left(nullif(btrim(_row ->> 'notes'), ''), 5000),
        _tags
      )
      returning id into _id;
      _ids := _ids || _id;
      _created := _created + 1;
    exception when others then
      _failed := _failed + 1;
      _errors := _errors || jsonb_build_object('row', _index, 'code', 'invalid');
    end;
  end loop;
  perform set_config('gradus.place_table', '', true);

  foreach _person in array coalesce(_assignees, '{}'::uuid[]) loop
    insert into public.contact_assignees (contact_id, assignee_id, user_id, assigned_by)
    select i, _person, _space, _uid from unnest(_ids) as i
    on conflict (contact_id, assignee_id) do nothing;
    get diagnostics _added = row_count;
    perform public.contacts_assigned_notify(_space, _person, _added, _uid);
  end loop;

  return jsonb_build_object(
    'created', _created,
    'duplicates', _duplicates,
    'failed', _failed,
    'errors', (select coalesce(jsonb_agg(e), '[]'::jsonb) from (
      select e from jsonb_array_elements(_errors) e limit 50
    ) x)
  );
end;
$function$;

-- contacts_owner_guard
CREATE OR REPLACE FUNCTION public.contacts_owner_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if _uid is not null and not public.is_space_owner(new.user_id) then
      new.owner_id := _uid;
    elsif new.owner_id is not null then
      if not public.contact_person_ok(new.user_id, new.owner_id) then
        raise exception 'contact_owner_not_member' using errcode = 'P0001';
      end if;
    else
      new.owner_id := case
        when public.contact_person_ok(new.user_id, coalesce(new.created_by, _uid))
          then coalesce(new.created_by, _uid)
        else new.user_id
      end;
    end if;
    return new;
  end if;
  if new.owner_id is not distinct from old.owner_id then
    return new;
  end if;
  if _uid is not null and not public.is_space_owner(new.user_id) then
    raise exception 'contact_owner_denied' using errcode = '42501';
  end if;
  new.owner_id := coalesce(new.owner_id, new.user_id);
  if not public.contact_person_ok(new.user_id, new.owner_id) then
    raise exception 'contact_owner_not_member' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

-- contacts_pick
CREATE OR REPLACE FUNCTION public.contacts_pick(_space uuid, _table uuid DEFAULT NULL::uuid, _city text DEFAULT NULL::text, _tag text DEFAULT NULL::text, _unclaimed boolean DEFAULT false, _limit integer DEFAULT 100)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or public.is_space_owner(_space) is not true then
    raise exception 'contact_assign_denied' using errcode = '42501';
  end if;
  return query select * from public.contacts_filter_ids(_space, _table, _city, _tag, _unclaimed, _limit);
end;
$function$;

-- contacts_set_owner
CREATE OR REPLACE FUNCTION public.contacts_set_owner(_space uuid, _contacts uuid[], _owner uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _changed integer;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if public.is_space_owner(_space) is not true then
    raise exception 'contact_assign_denied' using errcode = '42501';
  end if;
  if coalesce(cardinality(_contacts), 0) = 0 then
    return 0;
  end if;
  if cardinality(_contacts) > 5000 then
    raise exception 'contact_assign_too_many' using errcode = 'P0001';
  end if;
  if not public.contact_person_ok(_space, _owner) then
    raise exception 'contact_person_not_member' using errcode = 'P0001';
  end if;
  update public.contacts c
  set owner_id = _owner
  where c.user_id = _space
    and c.id = any (_contacts)
    and c.deleted_at is null
    and coalesce(c.owner_id, c.created_by, c.user_id) is distinct from _owner;
  get diagnostics _changed = row_count;
  return _changed;
end;
$function$;

-- contacts_unassign
CREATE OR REPLACE FUNCTION public.contacts_unassign(_space uuid, _contacts uuid[], _people uuid[] DEFAULT NULL::uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _removed integer;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if public.is_space_owner(_space) is not true then
    raise exception 'contact_assign_denied' using errcode = '42501';
  end if;
  if coalesce(cardinality(_contacts), 0) = 0 then
    return 0;
  end if;
  if cardinality(_contacts) > 5000 then
    raise exception 'contact_assign_too_many' using errcode = 'P0001';
  end if;
  delete from public.contact_assignees a
  where a.user_id = _space
    and a.contact_id = any (_contacts)
    and (_people is null or a.assignee_id = any (_people));
  get diagnostics _removed = row_count;
  return _removed;
end;
$function$;

-- crm_task_editable
CREATE OR REPLACE FUNCTION public.crm_task_editable(_owner uuid, _deal uuid, _contact uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    public.is_space_owner(_owner)
    or (
      public.is_space_member(_owner)
      and public.has_permission(_owner, 'tasks', 'update')
      and public.crm_task_target_visible(_owner, _deal, _contact)
    ),
    false
  );
$function$;

-- crm_task_target_visible
CREATE OR REPLACE FUNCTION public.crm_task_target_visible(_owner uuid, _deal uuid, _contact uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.is_space_owner(_owner)
    or (
      public.is_space_member(_owner)
      and (
        (
          _deal is not null
          and public.has_section_access(_owner, 'pipeline', 'view')
          and (
            public.has_permission(_owner, 'pipeline', 'view_all')
            or exists (
              select 1 from public.deal_assignees a
              join public.deals d on d.id = a.deal_id
              where a.deal_id = _deal and d.user_id = _owner and a.assignee_id = auth.uid()
            )
          )
          and (
            not (_owner = any (public.scope_stage_spaces()))
            or exists (
              select 1 from public.deals d
              where d.id = _deal and d.stage_id = any (public.scope_stages())
            )
          )
          and (
            not (_owner = any (public.scope_own_contact_spaces()))
            or exists (
              select 1 from public.deals d
              where d.id = _deal and public.deal_contacts_mine(d.id, d.assignee_id)
            )
          )
        )
        or (
          _contact is not null
          and (
            public.has_section_access(_owner, 'contacts', 'view')
            or public.has_section_access(_owner, 'cold_calling', 'view')
          )
          and (
            not (_owner = any (public.scope_contact_spaces()))
            or public.contact_in_scope(_contact, null, public.scope_contact_tables())
          )
          and (
            not (_owner = any (public.scope_own_contact_spaces()))
            or public.contact_is_mine(_contact)
          )
        )
      )
    ),
    false
  );
$function$;

-- crm_tasks_permission_guard
CREATE OR REPLACE FUNCTION public.crm_tasks_permission_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not public.is_client_request() or public.is_space_owner(new.user_id) then
    return new;
  end if;
  if new.assignee_id is distinct from auth.uid()
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and not public.has_permission(new.user_id, 'tasks', 'assign_others')
  then
    raise exception 'crm_task_assign_denied' using errcode = '42501';
  end if;
  return new;
end;
$function$;

-- deal_entry_writable
CREATE OR REPLACE FUNCTION public.deal_entry_writable(_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select _deal is not null and exists (
    select 1 from public.deals d
    where d.id = _deal
      and d.deleted_at is null
      and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
      and (
        public.is_space_owner(d.user_id)
        or d.user_id = any (public.permitted_spaces('pipeline', 'update'))
      )
  );
$function$;

-- deal_set_assignees
CREATE OR REPLACE FUNCTION public.deal_set_assignees(_deal uuid, _assignees uuid[])
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  _space uuid;
  _wanted uuid[] := array(select distinct x from unnest(_assignees) x where x is not null);
begin
  if cardinality(_wanted) = 0 then
    raise exception 'deal_assignees_empty' using errcode = 'check_violation';
  end if;
  if cardinality(_wanted) > 20 then
    raise exception 'deal_assignees_too_many' using errcode = 'check_violation';
  end if;
  select d.user_id into _space from public.deals d where d.id = _deal;
  if _space is null then
    raise exception 'deal_not_found' using errcode = 'no_data_found';
  end if;
  if not (public.is_space_owner(_space) or _space = any (public.permitted_spaces('pipeline', 'update'))) then
    raise exception 'deal_assignees_forbidden' using errcode = 'insufficient_privilege';
  end if;

  -- Only the new ones: someone already on it stays, even after leaving the space.
  insert into public.deal_assignees (user_id, deal_id, assignee_id)
  select _space, _deal, x from unnest(_wanted) x
  where not exists (
    select 1 from public.deal_assignees a where a.deal_id = _deal and a.assignee_id = x
  )
  on conflict do nothing;
  delete from public.deal_assignees a
  where a.deal_id = _deal and a.assignee_id <> all (_wanted);

  return query
    select a.assignee_id from public.deal_assignees a
    where a.deal_id = _deal
    order by a.created_at, a.assignee_id;
end;
$function$;

-- deals_permission_guard
CREATE OR REPLACE FUNCTION public.deals_permission_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  _stage boolean := new.stage_id is distinct from old.stage_id;
  _amount boolean := (new.value, new.currency) is distinct from (old.value, old.currency);
  _fields boolean := (new.title, new.description, new.contact_id, new.expected_close_date,
                      new.deadline_date, new.assignee_id)
                     is distinct from
                     (old.title, old.description, old.contact_id, old.expected_close_date,
                      old.deadline_date, old.assignee_id);
begin
  if not public.is_client_request() or public.is_space_owner(new.user_id) then
    return new;
  end if;
  if _stage and not public.has_permission(new.user_id, 'pipeline', 'change_stage') then
    raise exception 'deal_change_stage_denied' using errcode = '42501';
  end if;
  if _amount and not public.has_permission(new.user_id, 'pipeline', 'change_amount') then
    raise exception 'deal_change_amount_denied' using errcode = '42501';
  end if;
  if _fields and not public.has_permission(new.user_id, 'pipeline', 'update') then
    raise exception 'deal_update_denied' using errcode = '42501';
  end if;
  -- The order in a column and the reason of a loss go with moving or editing.
  if not _stage
     and (new.position is distinct from old.position or new.lost_reason is distinct from old.lost_reason)
     and not public.has_permission(new.user_id, 'pipeline', 'change_stage')
     and not public.has_permission(new.user_id, 'pipeline', 'update')
  then
    raise exception 'deal_update_denied' using errcode = '42501';
  end if;
  return new;
end;
$function$;

-- scope_deal_visible
CREATE OR REPLACE FUNCTION public.scope_deal_visible(_deal uuid, _space uuid, _assignee uuid, _stage uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.is_space_owner(_space)
    or (
      public.has_section_access(_space, 'pipeline', 'view')
      and (
        public.has_permission(_space, 'pipeline', 'view_all')
        or _assignee = auth.uid()
        or exists (
          select 1 from public.deal_assignees a
          where a.deal_id = _deal and a.assignee_id = auth.uid()
        )
      )
      and (
        not (_space = any (public.scope_stage_spaces()))
        or _stage = any (public.scope_stages())
      )
      and (
        not (_space = any (public.scope_own_contact_spaces()))
        or public.deal_contacts_mine(_deal, _assignee)
      )
    ),
    false
  );
$function$;

-- trash_may_delete
CREATE OR REPLACE FUNCTION public.trash_may_delete(_kind text, _id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _space uuid;
  _assignee uuid;
  _stage uuid;
  _created_by uuid;
begin
  if _uid is null then
    return false;
  end if;
  if _kind = 'deal' then
    select d.user_id, d.assignee_id, d.stage_id into _space, _assignee, _stage
    from public.deals d where d.id = _id;
    return _space is not null and (
      public.is_space_owner(_space)
      or (
        _space = any (public.permitted_spaces('pipeline', 'delete'))
        and (
          _assignee = _uid
          or public.is_deal_assignee(_id)
          or _space = any (public.permitted_spaces('pipeline', 'view_all'))
        )
        and (
          not (_space = any (public.scope_stage_spaces()))
          or _stage = any (public.scope_stages())
        )
        -- 36.1: a deal with someone else's contact only for its people.
        and (
          not (_space = any (public.scope_own_contact_spaces()))
          or public.deal_contacts_mine(_id, _assignee)
        )
      )
    );
  elsif _kind = 'contact' then
    select c.user_id, c.created_by into _space, _created_by
    from public.contacts c where c.id = _id;
    return _space is not null and (
      public.is_space_owner(_space)
      or (
        _space = any (public.permitted_spaces('contacts', 'delete'))
        and (
          not (_space = any (public.scope_contact_spaces()))
          or public.contact_in_scope(_id, _created_by, public.scope_contact_tables())
        )
        -- 36.1: only their own contacts.
        and (
          not (_space = any (public.scope_own_contact_spaces()))
          or public.contact_is_mine(_id)
        )
      )
    );
  end if;
  return false;
end;
$function$;

-- search_matches
-- Loads pg_trgm before the function sets its threshold (db push is denied otherwise).
select extensions.similarity('', '');
CREATE OR REPLACE FUNCTION public.search_matches(_kind text, _q text, _phones text[], _amount_digits text, _limit integer)
 RETURNS TABLE(id uuid, rank real)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET "pg_trgm.word_similarity_threshold" TO '0.45'
AS $function$
#variable_conflict use_column
declare
  _uid uuid := public.current_workspace_id();
  -- Postgres cannot hide a column per row: without "see amounts" a worker
  -- does not find deals by their value either.
  _amounts boolean := public.has_permission(_uid, 'pipeline', 'see_amounts');
  _text boolean := length(coalesce(_q, '')) >= 2;
  _lim integer := least(greatest(coalesce(_limit, 6), 1), 50);
  -- 32.1: a worker ranks only the records in their sight, before the cut.
  _owner boolean := public.is_space_owner(_uid);
  _scoped boolean := not (public.is_space_owner(_uid)) and _uid = any (public.scope_contact_spaces());
  _tables uuid[] := public.scope_contact_tables();
  -- 36.1: with "only their own contacts", only those.
  _own boolean := not (public.is_space_owner(_uid)) and _uid = any (public.scope_own_contact_spaces());
  -- 34.1: milestones and their tasks as shared, and the tasks assigned to the account.
  _milestones uuid[] := case when public.is_space_owner(_uid) then '{}'::uuid[]
    else public.milestone_reach('view') || public.milestone_assigned() end;
  _tasks uuid[] := case when public.is_space_owner(_uid) then '{}'::uuid[] else public.task_reach() end;
  _reach_milestones uuid[] := case when public.is_space_owner(_uid) then '{}'::uuid[]
    else public.milestone_reach('view') end;
begin
  if _uid is null then
    return;
  end if;
  _phones := coalesce(_phones, '{}');

  -- _uid is the workspace; a worker only finds what their sections let them see.
  if not coalesce(case _kind
    when 'contact' then public.has_section_access(_uid, 'contacts', 'view')
                        or public.has_section_access(_uid, 'cold_calling', 'view')
    when 'deal' then public.has_section_access(_uid, 'pipeline', 'view')
    when 'milestone' then public.is_space_member(_uid)
    when 'task' then public.is_space_member(_uid)
    when 'event' then public.has_section_access(_uid, 'calendar', 'view')
    when 'transaction' then public.has_permission(_uid, 'finance', 'view')
    when 'invoice' then public.has_permission(_uid, 'invoices', 'view')
    when 'worker' then public.is_space_owner(_uid)
    else false
  end, false) then
    return;
  end if;

  if _kind = 'contact' then
    return query
    with hits as (
      select c.id,
        public.search_rank(
          _q,
          coalesce(nullif(c.company_name, ''), concat_ws(' ', c.first_name, c.last_name)),
          public.search_doc(c.company_name, c.first_name, c.last_name, c.email)
        ) as r,
        c.updated_at
      from public.contacts c
      where _text
        and c.user_id = _uid
        and (
          public.search_doc(c.company_name, c.first_name, c.last_name, c.email) like '%' || _q || '%'
          or _q operator(extensions.<%) public.search_doc(c.company_name, c.first_name, c.last_name, c.email)
        )
      union all
      select c.id, 2.2::real, c.updated_at
      from unnest(_phones) as p(pattern)
      join public.contacts c on c.phone_normalized like p.pattern
      where c.user_id = _uid
    )
    select h.id, max(h.r)::real
    from hits h
    join public.contacts sc on sc.id = h.id
    where sc.deleted_at is null
      and (not _scoped or public.contact_in_scope(sc.id, sc.created_by, _tables))
      and (not _own or public.contact_is_mine(sc.id, coalesce(sc.owner_id, sc.created_by, sc.user_id)))
    group by h.id
    order by max(h.r) desc, max(h.updated_at) desc
    limit _lim;

  elsif _kind = 'deal' then
    return query
    with contact_ids as (
      select c.id
      from public.contacts c
      where _text
        and c.user_id = _uid
        and (
          public.search_doc(c.company_name, c.first_name, c.last_name, c.email) like '%' || _q || '%'
          or _q operator(extensions.<%) public.search_doc(c.company_name, c.first_name, c.last_name, c.email)
        )
    ),
    hits as (
      select d.id, public.search_rank(_q, d.title, public.search_doc(d.title)) as r, d.updated_at
      from public.deals d
      where _text
        and d.user_id = _uid
        and (
          public.search_doc(d.title) like '%' || _q || '%'
          or _q operator(extensions.<%) public.search_doc(d.title)
        )
      union all
      select d.id, 1.4::real, d.updated_at
      from public.deals d
      where d.user_id = _uid and d.contact_id in (select ci.id from contact_ids ci)
      union all
      -- 33.1: what was written into a deal's history finds the deal (below
      -- the title and the contact; only what the worker may see of it stays).
      select a.deal_id, 1.2::real, a.created_at
      from public.contact_activities a
      where _text
        and a.user_id = _uid
        and a.deal_id is not null
        and a.type::text in ('note', 'call', 'meeting', 'email', 'sms', 'other')
        and public.search_doc(a.content) like '%' || _q || '%'
      union all
      select d.id, (case when trunc(d.value)::text = _amount_digits then 2.4 else 1 end)::real, d.updated_at
      from public.deals d
      where _amount_digits is not null
        and _amounts
        and d.user_id = _uid
        and d.value is not null
        and (
          trunc(d.value)::text = _amount_digits
          or (length(_amount_digits) >= 3 and trunc(d.value)::text like _amount_digits || '%')
        )
    )
    select h.id, max(h.r)::real
    from hits h
    join public.deals sd on sd.id = h.id
    where sd.deleted_at is null
      and (_owner or public.scope_deal_visible(sd.id, sd.user_id, sd.assignee_id, sd.stage_id))
    group by h.id
    order by max(h.r) desc, max(h.updated_at) desc
    limit _lim;

  elsif not _text then
    return;

  elsif _kind = 'milestone' then
    return query
    select m.id, public.search_rank(_q, m.title, public.search_doc(m.title, m.description)) as r
    from public.milestones m
    where m.user_id = _uid
      and (_owner or m.id = any (_milestones))
      and (
        public.search_doc(m.title, m.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(m.title, m.description)
      )
    order by r desc, m.updated_at desc
    limit _lim;

  elsif _kind = 'task' then
    return query
    select t.id, public.search_rank(_q, t.title, public.search_doc(t.title, t.description)) as r
    from public.tasks t
    where t.user_id = _uid
      and (_owner or t.milestone_id = any (_reach_milestones) or t.id = any (_tasks))
      and (
        public.search_doc(t.title, t.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(t.title, t.description)
      )
    order by r desc, t.updated_at desc
    limit _lim;

  elsif _kind = 'event' then
    return query
    select ev.id, public.search_rank(_q, ev.title, public.search_doc(ev.title, ev.description)) as r
    from public.calendar_events ev
    where ev.user_id = _uid
      and (
        public.search_doc(ev.title, ev.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(ev.title, ev.description)
      )
    order by r desc, ev.updated_at desc
    limit _lim;

  elsif _kind = 'transaction' then
    return query
    select tr.id, public.search_rank(_q, tr.description, public.search_doc(tr.description)) as r
    from public.transactions tr
    where tr.user_id = _uid
      and (
        public.search_doc(tr.description) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(tr.description)
      )
    order by r desc, tr.updated_at desc
    limit _lim;

  elsif _kind = 'invoice' then
    return query
    select i.id, public.search_rank(_q, i.number, public.search_doc(i.number, i.customer_name)) as r
    from public.invoices i
    where i.user_id = _uid
      and (
        public.search_doc(i.number, i.customer_name) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(i.number, i.customer_name)
      )
    order by r desc, i.updated_at desc
    limit _lim;

  elsif _kind = 'worker' then
    return query
    select w.id, public.search_rank(_q, w.name, public.search_doc(w.name, w.job_title, p.username)) as r
    from public.workers w
    -- 34.4: the worker's @username finds them too ("@jana" or "jana.n").
    left join public.profiles p on p.id = w.user_id
    where w.owner_id = _uid
      and (
        public.search_doc(w.name, w.job_title, p.username) like '%' || _q || '%'
        or (char_length(ltrim(_q, '@')) >= 2 and lower(p.username) like ltrim(_q, '@') || '%')
        or _q operator(extensions.<%) public.search_doc(w.name, w.job_title, p.username)
      )
    order by r desc, w.updated_at desc
    limit _lim;
  end if;
end;
$function$;

-- meetings_daily
CREATE OR REPLACE FUNCTION public.meetings_daily(_from date, _to date, _timezone text, _actor uuid DEFAULT NULL::uuid)
 RETURNS TABLE(day date, meetings integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with who as (
    select
      public.current_workspace_id() as ws,
      case
        when public.is_space_owner(public.current_workspace_id())
          or public.has_permission(public.current_workspace_id(), 'cold_calling', 'view_others_stats')
        then _actor
        else auth.uid()
      end as actor
  )
  select (m.created_at at time zone _timezone)::date as day, count(*)::integer
  from public.contact_table_moves m
  join public.contact_tables t on t.id = m.to_table_id
  cross join who
  where m.user_id = who.ws
    and (who.actor is null or m.actor_id = who.actor)
    and t.system_key = 'meeting_scheduled'
    and m.created_at >= (_from::timestamp at time zone _timezone)
    and m.created_at < ((least(_to, _from + 400) + 1)::timestamp at time zone _timezone)
  group by 1
  order by 1;
$function$;

-- prospecting_daily_seconds
CREATE OR REPLACE FUNCTION public.prospecting_daily_seconds(_from date, _to date, _timezone text, _actor uuid DEFAULT NULL::uuid)
 RETURNS TABLE(day date, seconds integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with who as (
    select
      public.current_workspace_id() as ws,
      case
        when public.is_space_owner(public.current_workspace_id())
          or public.has_permission(public.current_workspace_id(), 'cold_calling', 'view_others_stats')
        then _actor
        else auth.uid()
      end as actor
  ),
  days as (
    select
      d::date as day,
      (d::date::timestamp at time zone _timezone) as day_start,
      ((d::date + 1)::timestamp at time zone _timezone) as day_end
    from generate_series(_from, least(_to, _from + 400), interval '1 day') d
  ),
  segments as (
    select s.started_at, public.prospecting_effective_end(s) as ended_at
    from public.prospecting_segments s, who
    where s.user_id = who.ws
      and (who.actor is null or s.actor_id = who.actor)
      and s.started_at < (select max(day_end) from days)
      and coalesce(s.ended_at, now()) > (select min(day_start) from days)
  )
  select
    days.day,
    -- least/greatest skip NULLs, so days without a segment must be filtered out explicitly.
    coalesce(sum(extract(epoch from
      least(segments.ended_at, days.day_end) - greatest(segments.started_at, days.day_start)
    )) filter (where segments.started_at is not null), 0)::integer
  from days
  left join segments
    on segments.started_at < days.day_end and segments.ended_at > days.day_start
  group by days.day
  order by days.day;
$function$;

-- 37.3 (3/4): the owner check of milestones, tasks, Grady's notes context,
-- the game and the tutorial through is_space_owner() / owned_spaces() (path B
-- of docs/vic-firem.md, step 3). Functions that work in the owner's active
-- space write to that space instead of auth.uid(); XP, the profile and notes
-- stay the person's. Same signature, return type, security and search path.

-- milestone_can_edit
CREATE OR REPLACE FUNCTION public.milestone_can_edit(_milestone uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null and exists (
      select 1 from public.milestones m
      where m.id = _milestone
        and (
          public.is_space_owner(m.user_id)
          or exists (
            select 1 from public.milestone_reach_of(auth.uid()) r
            where r.milestone_id = m.id and r.can_edit
          )
        )
    ),
    false
  );
$function$;

-- milestone_my_role
CREATE OR REPLACE FUNCTION public.milestone_my_role(_milestone uuid)
 RETURNS TABLE(role text, can_share boolean, company_access text, author boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with r as (
    select x.can_edit from public.milestone_reach_of(auth.uid()) x where x.milestone_id = _milestone
  )
  select
    case
      when public.is_space_owner(m.user_id) then 'owner'
      when exists (select 1 from r where r.can_edit) then 'editor'
      when exists (select 1 from r) then 'viewer'
      when _milestone = any (public.milestone_assigned()) then 'assignee'
    end,
    public.is_space_owner(m.user_id)
      or (m.created_by = auth.uid() and public.has_permission(m.user_id, 'milestones', 'update')),
    m.company_access,
    m.created_by = auth.uid()
  from public.milestones m
  where m.id = _milestone
    and auth.uid() is not null
    and public.is_space_member(m.user_id);
$function$;

-- milestone_share_remove
CREATE OR REPLACE FUNCTION public.milestone_share_remove(_milestone uuid, _share uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _m public.milestones;
begin
  select * into _m from public.milestones where id = _milestone;
  if _uid is null or _m.id is null or not public.is_space_member(_m.user_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not (public.is_space_owner(_m.user_id)
          or (_m.created_by = _uid and public.has_permission(_m.user_id, 'milestones', 'update'))) then
    raise exception 'milestone_share_denied' using errcode = 'P0001';
  end if;
  if public.workspace_read_only(_m.user_id) then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  if _share is null then
    perform set_config('gradus.milestone_sharing', 'on', true);
    update public.milestones set company_access = 'none' where id = _milestone;
    perform set_config('gradus.milestone_sharing', '', true);
  else
    delete from public.milestone_shares where id = _share and milestone_id = _milestone;
  end if;
end;
$function$;

-- milestone_share_set
CREATE OR REPLACE FUNCTION public.milestone_share_set(_milestone uuid, _target_kind text, _target uuid, _role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _m public.milestones;
begin
  select * into _m from public.milestones where id = _milestone;
  if _uid is null or _m.id is null or not public.is_space_member(_m.user_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not (public.is_space_owner(_m.user_id)
          or (_m.created_by = _uid and public.has_permission(_m.user_id, 'milestones', 'update'))) then
    raise exception 'milestone_share_denied' using errcode = 'P0001';
  end if;
  if _role not in ('viewer', 'editor') or _target_kind not in ('space', 'member', 'group') then
    raise exception 'milestone_share_target' using errcode = 'P0001';
  end if;
  if public.workspace_read_only(_m.user_id) then
    raise exception 'read_only' using errcode = 'P0001';
  end if;

  if _target_kind = 'space' then
    perform set_config('gradus.milestone_sharing', 'on', true);
    update public.milestones set company_access = _role where id = _milestone;
    perform set_config('gradus.milestone_sharing', '', true);
    return;
  end if;

  if _target is null then
    raise exception 'milestone_share_target' using errcode = 'P0001';
  end if;
  if _target_kind = 'member' then
    -- The owner of the space and the author have it anyway.
    if not public.space_member_of(_m.user_id, _target) or _target = _m.user_id then
      raise exception 'milestone_share_target' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.worker_groups g where g.id = _target and g.owner_id = _m.user_id) then
    raise exception 'milestone_share_target' using errcode = 'P0001';
  end if;

  insert into public.milestone_shares (space_id, milestone_id, target_kind, target_user_id, group_id, role, created_by)
  values (
    _m.user_id, _milestone, _target_kind,
    case when _target_kind = 'member' then _target end,
    case when _target_kind = 'group' then _target end,
    _role, _uid
  )
  on conflict (milestone_id, target_kind, coalesce(target_user_id, group_id))
  do update set role = excluded.role;
end;
$function$;

-- move_task
CREATE OR REPLACE FUNCTION public.move_task(_task_id uuid, _parent_id uuid, _position integer)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _task public.tasks;
  _parent public.tasks;
  _old_parent uuid;
  _siblings uuid[];
  _index integer;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;

  select * into _task from public.tasks where id = _task_id;
  if not found then
    raise exception 'task_not_found' using errcode = 'no_data_found';
  end if;
  if not (public.is_space_owner(_task.user_id) or public.milestone_can_edit(_task.milestone_id)) then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tasks_tree:' || _task.milestone_id::text, 0));
  select * into _task from public.tasks where id = _task_id for update;
  if not found then
    raise exception 'task_not_found' using errcode = 'no_data_found';
  end if;
  _old_parent := _task.parent_task_id;

  if _parent_id is not null then
    select * into _parent from public.tasks where id = _parent_id;
    if not found
      or _parent.user_id <> _task.user_id
      or _parent.milestone_id <> _task.milestone_id
    then
      raise exception 'task_parent_invalid' using errcode = 'check_violation';
    end if;
  end if;

  select coalesce(array_agg(t.id order by t.position, t.created_at, t.id), '{}')
  into _siblings
  from public.tasks t
  where t.milestone_id = _task.milestone_id
    and t.parent_task_id is not distinct from _parent_id
    and t.id <> _task_id;
  _index := least(greatest(coalesce(_position, 0), 0), cardinality(_siblings));
  _siblings := _siblings[1:_index] || _task_id || _siblings[_index + 1:];

  if _old_parent is distinct from _parent_id then
    update public.tasks set parent_task_id = _parent_id where id = _task_id;
  end if;

  update public.tasks t
  set position = s.ord - 1
  from unnest(_siblings) with ordinality as s(id, ord)
  where t.id = s.id and t.position <> s.ord - 1;

  if _old_parent is distinct from _parent_id then
    update public.tasks t
    set position = s.ord - 1
    from (
      select o.id, row_number() over (order by o.position, o.created_at, o.id) as ord
      from public.tasks o
      where o.milestone_id = _task.milestone_id
        and o.parent_task_id is not distinct from _old_parent
    ) s
    where t.id = s.id and t.position <> s.ord - 1;
  end if;
end;
$function$;

-- task_comment_resolve
CREATE OR REPLACE FUNCTION public.task_comment_resolve(_comment uuid, _resolved boolean DEFAULT true)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _row public.task_comments;
  _facts record;
  _at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into _row from public.task_comments c where c.id = _comment;
  if _row.id is null or _row.deleted_at is not null
     or not public.task_visible_to(_row.task_kind, _row.task_id, auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not _row.needs_action then
    raise exception 'comment_not_review' using errcode = 'P0001';
  end if;
  select * into _facts from public.task_facts(_row.task_kind, _row.task_id);
  if not (
    _row.author_id = auth.uid()
    or _facts.assignee = auth.uid()
    or public.is_space_owner(_row.space_id)
    or public.task_editable(_row.task_kind, _row.task_id)
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.task_comments
  set resolved_at = case when _resolved then coalesce(resolved_at, now()) end,
      resolved_by = case when _resolved then coalesce(resolved_by, auth.uid()) end
  where id = _comment
  returning resolved_at into _at;
  return _at;
end;
$function$;

-- task_dependency_remove
CREATE OR REPLACE FUNCTION public.task_dependency_remove(_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _row public.task_dependencies;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into _row from public.task_dependencies d where d.id = _id;
  if _row.id is null or not public.is_space_member(_row.space_id) then
    return false;
  end if;
  if not (
    public.is_space_owner(_row.space_id)
    or public.task_editable(_row.blocker_kind, _row.blocker_id)
    or public.task_editable(_row.blocked_kind, _row.blocked_id)
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.task_dependencies where id = _id;
  return true;
end;
$function$;

-- task_editable
CREATE OR REPLACE FUNCTION public.task_editable(_kind text, _id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _space uuid;
  _milestone uuid;
  _assignee uuid;
begin
  if auth.uid() is null then
    return false;
  end if;
  if _kind = 'milestone' then
    select t.user_id, t.milestone_id, t.assignee_id into _space, _milestone, _assignee
    from public.tasks t where t.id = _id;
    return _space is not null
      and (public.is_space_owner(_space) or public.milestone_can_edit(_milestone) or _assignee = auth.uid());
  elsif _kind = 'crm' then
    select t.user_id, t.assignee_id into _space, _assignee from public.crm_tasks t where t.id = _id;
    return _space is not null
      and (
        public.is_space_owner(_space)
        or (public.is_space_member(_space)
            and (_assignee = auth.uid() or public.has_permission(_space, 'tasks', 'update')))
      );
  elsif _kind = 'owner' then
    select t.owner_id into _space from public.worker_tasks t where t.id = _id;
    return public.is_space_owner(_space);
  end if;
  return false;
end;
$function$;

-- tasks_assignee_guard
CREATE OR REPLACE FUNCTION public.tasks_assignee_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _unassign boolean := coalesce(current_setting('gradus.tasks_unassign', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if new.assignee_id is not null then
      if not public.task_assignee_valid(new.user_id, new.assignee_id) then
        raise exception 'task_assignee_invalid' using errcode = 'P0001';
      end if;
      new.assigned_by := _uid;
      new.assigned_at := now();
    else
      new.assigned_by := null;
      new.assigned_at := null;
    end if;
    return new;
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    if new.assignee_id is not null and not public.task_assignee_valid(new.user_id, new.assignee_id) then
      raise exception 'task_assignee_invalid' using errcode = 'P0001';
    end if;
    new.assigned_by := case when new.assignee_id is null then null else _uid end;
    new.assigned_at := case when new.assignee_id is null then null else now() end;
  else
    new.assigned_by := old.assigned_by;
    new.assigned_at := old.assigned_at;
  end if;

  if _uid is not null and not _unassign and not public.is_space_owner(new.user_id)
     and not public.milestone_can_edit(new.milestone_id) then
    if new.milestone_id is distinct from old.milestone_id
       or new.parent_task_id is distinct from old.parent_task_id
       or new.position is distinct from old.position
       or new.title is distinct from old.title
       or new.assignee_id is distinct from old.assignee_id
       or new.user_id is distinct from old.user_id
       or new.template_id is distinct from old.template_id then
      raise exception 'task_assignee_only' using errcode = 'P0001';
    end if;
    -- Status goes up and down the tree on its own; the rest only on one's own task.
    if (new.description is distinct from old.description or new.due_date is distinct from old.due_date)
       and old.assignee_id is distinct from _uid then
      raise exception 'task_assignee_only' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$function$;

-- jarvis_notes
CREATE OR REPLACE FUNCTION public.jarvis_notes(_query text DEFAULT NULL::text, _body_chars integer DEFAULT 12000, _space uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, title text, updated_at timestamp with time zone, pinned boolean, recent boolean, links jsonb, match_rank real, body text, kind text, author text, role text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  _uid uuid := auth.uid();
  _sp uuid;
  _chars integer := least(greatest(coalesce(_body_chars, 12000), 0), 12000);
  _tsq tsquery;
  _word text;
  _words integer := 0;
begin
  if _uid is null then
    return;
  end if;
  _sp := coalesce(_space, public.current_workspace_id());
  if not public.is_space_member(_sp) then
    return;
  end if;
  foreach _word in array regexp_split_to_array(
    public.search_norm(left(coalesce(_query, ''), 2000)), '[^a-z0-9]+'
  ) loop
    continue when char_length(_word) < 3;
    _words := _words + 1;
    exit when _words > 12;
    _tsq := case
      when _tsq is null then to_tsquery('simple', _word || ':*')
      else _tsq || to_tsquery('simple', _word || ':*')
    end;
  end loop;

  return query
  with roles as (
    select r.note_id, r.role from public.note_roles_of(_uid, null) r
  ),
  live as (
    select n.id, n.title, n.updated_at, n.pinned and n.user_id = _uid as pinned, n.content_text,
      n.search_vector, n.kind, n.user_id, n.space_id,
      case when n.user_id = _uid then 'owner' else r.role end as role
    from public.notes n
    left join roles r on r.note_id = n.id
    where n.space_id = _sp
      and n.deleted_at is null
      and (n.user_id = _uid or r.note_id is not null)
      and not exists (select 1 from public.note_dismissals d where d.note_id = n.id and d.user_id = _uid)
  ),
  recent as (
    select l.id from live l order by l.updated_at desc limit 50
  ),
  pinned as (
    select l.id from live l where l.pinned order by l.updated_at desc limit 20
  ),
  linked as (
    select
      nl.note_id,
      jsonb_agg(
        jsonb_build_object(
          'kind', case when nl.task_id is null then 'milestone' else 'task' end,
          'title', coalesce(t.title, m.title)
        )
        order by nl.created_at
      ) as links
    from public.note_links nl
    left join public.tasks t on t.id = nl.task_id
    join public.milestones m on m.id = coalesce(nl.milestone_id, t.milestone_id)
    where nl.user_id = _uid
      and m.user_id = any ((select public.owned_spaces())::uuid[])
      and m.status = 'active'
      and (nl.task_id is null or t.status <> 'done')
      and nl.note_id in (select l.id from live l)
    group by nl.note_id
    order by max(nl.created_at) desc
    limit 20
  ),
  matched as (
    select l.id, ts_rank(l.search_vector, _tsq)::real as rank
    from live l
    where _tsq is not null and l.search_vector @@ _tsq
    order by rank desc, l.updated_at desc
    limit 3
  )
  select
    l.id,
    l.title,
    l.updated_at,
    l.pinned,
    exists (select 1 from recent r where r.id = l.id) as recent,
    coalesce(k.links, '[]'::jsonb) as links,
    x.rank as match_rank,
    case
      when exists (select 1 from pinned p where p.id = l.id) or k.note_id is not null or x.id is not null
        then left(l.content_text, _chars)
    end as body,
    l.kind,
    case when l.user_id = _uid then null else public.space_person_name(l.space_id, l.user_id) end,
    l.role
  from live l
  left join linked k on k.note_id = l.id
  left join matched x on x.id = l.id
  where exists (select 1 from recent r where r.id = l.id)
    or exists (select 1 from pinned p where p.id = l.id)
    or k.note_id is not null
    or x.id is not null
  order by l.updated_at desc;
end;
$function$;

-- award_xp
CREATE OR REPLACE FUNCTION public.award_xp(_reason text, _ref_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _space uuid;
  _mode text;
  _tz text;
  _today date;
  _day_start timestamptz;
  _ref uuid;
  _before bigint;
  _after bigint;
  _gained integer := 0;
  _xp integer;
  _id uuid;
  _milestone record;
  _streak integer;
  _level_before integer;
  _level_after integer;
  _unlocks jsonb := '[]'::jsonb;
  _achievements jsonb := '[]'::jsonb;
  _playing boolean;
  _tutorial jsonb;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if _reason is null or _reason not in (
    'task_completed', 'milestone_completed', 'deal_won', 'meeting_booked', 'contact_moved',
    'contact_generated', 'call_30min', 'calendar_event', 'transaction_added', 'daily_login',
    'tutorial_completed'
  ) then
    raise exception 'unknown_xp_reason' using errcode = 'check_violation';
  end if;
  if _ref_id is not null then
    begin
      _ref := _ref_id::uuid;
    exception when invalid_text_representation then
      raise exception 'invalid_ref' using errcode = 'check_violation';
    end;
  end if;

  -- One award at a time per user, so two parallel calls cannot both fit under a cap.
  perform pg_advisory_xact_lock(hashtext('award_xp:' || _uid::text));

  select p.mode into _mode from public.profiles p where p.id = _uid;
  _tz := public.game_timezone(_uid);
  _today := (now() at time zone _tz)::date;
  _day_start := _today::timestamp at time zone _tz;
  select coalesce(sum(e.xp), 0) into _before from public.xp_events e where e.user_id = _uid;

  -- Tool mode earns nothing; a worker's actions belong to the owner's space, not to a game.
  _space := public.current_workspace_id();
  _playing := _mode = 'game' and public.is_space_owner(_space);

  if _playing then
    case _reason
    when 'task_completed' then
      select t.id, case when t.parent_task_id is null then 10 else 5 end
      into _id, _xp
      from public.tasks t
      where t.id = _ref and t.user_id = _space and t.status = 'done' and not t.is_demo
        and (t.completed_by is null or t.completed_by = _uid);
      if _id is not null then
        _gained := public.game_grant(_uid, 'task_completed', _id::text, _xp, _day_start);
      end if;

    when 'milestone_completed' then
      select m.id, m.template_id, m.completed_at, pm.xp as template_xp, pm.unlock_key
      into _milestone
      from public.milestones m
      left join public.path_milestones pm on pm.id = m.template_id
      where m.id = _ref and m.user_id = _space and m.status = 'completed' and not m.is_demo;
      if _milestone.id is not null then
        if _milestone.template_xp is not null then
          -- Keyed by the template: deleting and re-adding the step never pays twice.
          _gained := public.game_grant(
            _uid, 'milestone_completed', 'template:' || _milestone.template_id::text,
            _milestone.template_xp, _day_start
          );
        else
          _gained := public.game_grant(
            _uid, 'milestone_completed', _milestone.id::text, 100, _day_start, 'milestone_custom'
          );
        end if;
        if _milestone.unlock_key is not null then
          select coalesce(jsonb_agg(public.game_unlock_json(u.key, 'milestone', null)), '[]'::jsonb)
          into _unlocks
          from public.unlocks u
          where u.user_id = _uid and u.key = _milestone.unlock_key
            and u.unlocked_at >= _milestone.completed_at;
        end if;
      end if;

    when 'deal_won' then
      select d.id, 150 + least(150, floor(greatest(coalesce(d.value, 0), 0) / 1000))::integer
      into _id, _xp
      from public.deals d
      where d.id = _ref and d.user_id = _space and d.won_at is not null and not d.is_demo;
      if _id is not null then
        _gained := public.game_grant(_uid, 'deal_won', _id::text, _xp, _day_start);
      end if;

    when 'meeting_booked', 'calendar_event' then
      select e.id into _id
      from public.calendar_events e
      where e.user_id = _space and coalesce(e.actor_id, _uid) = _uid and not e.is_demo
        and (e.kind = 'meeting') = (_reason = 'meeting_booked')
        and (case when _ref is not null then e.id = _ref else e.created_at >= _day_start end)
        and not exists (
          select 1 from public.xp_events x
          where x.user_id = _uid and x.kind = _reason and x.idempotency_key = e.id::text
        )
      order by e.created_at desc
      limit 1;
      if _id is not null then
        _gained := public.game_grant(
          _uid, _reason, _id::text, case when _reason = 'meeting_booked' then 40 else 5 end, _day_start
        );
      end if;

    when 'contact_moved' then
      select m.id into _id
      from public.contact_table_moves m
      where m.user_id = _space and coalesce(m.actor_id, _uid) = _uid
        and not exists (
          select 1 from public.contacts c where c.id = m.contact_id and c.is_demo
        )
        and (case when _ref is not null then m.id = _ref else m.created_at >= _day_start end)
        and not exists (
          select 1 from public.xp_events x
          where x.user_id = _uid and x.kind = 'contact_moved' and x.idempotency_key = m.id::text
        )
      order by m.created_at desc
      limit 1;
      if _id is not null then
        _gained := public.game_grant(_uid, 'contact_moved', _id::text, 5, _day_start);
      end if;

    when 'transaction_added' then
      -- Only what the user typed in; bookings by the pipeline, Fakturoid or
      -- recurring payments are not the user's action.
      select t.id into _id
      from public.transactions t
      where t.user_id = _space and t.source = 'manual'
        and (case when _ref is not null then t.id = _ref else t.created_at >= _day_start end)
        and not exists (
          select 1 from public.xp_events x
          where x.user_id = _uid and x.kind = 'transaction_added' and x.idempotency_key = t.id::text
        )
      order by t.created_at desc
      limit 1;
      if _id is not null then
        _gained := public.game_grant(_uid, 'transaction_added', _id::text, 5, _day_start);
      end if;

    when 'contact_generated' then
      for _id in
        select c.id
        from public.contacts c
        where c.user_id = _space and c.source = 'generated'
          and (case when _ref is not null then c.id = _ref else c.created_at >= _day_start end)
          and not exists (
            select 1 from public.xp_events x
            where x.user_id = _uid and x.kind = 'contact_generated' and x.idempotency_key = c.id::text
          )
        order by c.created_at
        limit 30
      loop
        _xp := public.game_grant(_uid, 'contact_generated', _id::text, 1, _day_start);
        exit when _xp = 0;
        _gained := _gained + _xp;
      end loop;

    when 'call_30min' then
      if public.prospecting_seconds_for_day(_today, _tz) >= 1800 then
        _gained := public.game_grant(_uid, 'call_30min', _today::text, 30, _day_start);
      end if;

    when 'tutorial_completed' then
      -- Once per kind of tutorial, and only when the profile says it was finished.
      select p.tutorial into _tutorial from public.profiles p where p.id = _uid;
      if _tutorial ->> 'outcome' = 'finished'
         and _tutorial ->> 'mode' in ('quick', 'full')
         and _tutorial ->> 'finished_at' is not null
      then
        _gained := public.game_grant(
          _uid, 'tutorial_completed', 'tutorial:' || (_tutorial ->> 'mode'),
          case when _tutorial ->> 'mode' = 'full' then 100 else 25 end, _day_start
        );
      end if;

    when 'daily_login' then
      select g.streak into _streak from public.game_streak(_uid, _tz) g;
      _gained := public.game_grant(
        _uid, 'daily_login', _today::text, 10 * least(3, greatest(1, _streak)), _day_start
      );
    end case;
  end if;

  _after := _before + _gained;
  _level_before := public.game_level_for_xp(_before);
  _level_after := public.game_level_for_xp(_after);

  if _level_after > _level_before then
    insert into public.unlocks (user_id, key)
    select _uid, r.unlock_key
    from public.level_rewards r
    where r.level > _level_before and r.level <= _level_after
    on conflict (user_id, key) do nothing;

    select _unlocks || coalesce(jsonb_agg(
      public.game_unlock_json(r.unlock_key, 'level', r.level) order by r.level, r.unlock_key
    ), '[]'::jsonb)
    into _unlocks
    from public.level_rewards r
    where r.level > _level_before and r.level <= _level_after;
  end if;

  if _playing then
    _achievements := public.game_evaluate_achievements(_uid, _tz);
  end if;

  select g.streak into _streak from public.game_streak(_uid, _tz) g;

  return jsonb_build_object(
    'awarded', _gained > 0,
    'xp', _gained,
    'reason', _reason,
    'total_xp', _after,
    'previous_level', _level_before,
    'level', _level_after,
    'leveled_up', _level_after > _level_before,
    'unlocks', _unlocks,
    'achievements', _achievements,
    'streak', _streak
  );
end;
$function$;

-- choose_path
CREATE OR REPLACE FUNCTION public.choose_path(_path_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _space uuid := public.current_workspace_id();
  _old text;
  _locale text;
  _position integer;
  _pm public.path_milestones;
  _milestone_id uuid;
  _added integer := 0;
  _removed integer := 0;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if not public.is_space_owner(_space) then
    raise exception 'workers_have_no_path' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.paths where key = _path_key) then
    raise exception 'unknown_path' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtext('choose_path:' || _uid::text));

  select p.path_key into _old from public.profiles p where p.id = _uid;
  select coalesce(s.locale, 'en') into _locale from public.user_settings s where s.user_id = _space;
  _locale := case when _locale = 'cs' then 'cs' else 'en' end;

  if _old is not null and _old <> _path_key then
    with gone as (
      delete from public.milestones m
      using public.path_milestones pm
      where m.template_id = pm.id
        and pm.path_key = _old
        and m.user_id = _space
        and m.completed_at is null
        and not exists (
          select 1 from public.tasks t where t.milestone_id = m.id and t.status = 'done'
        )
      returning 1
    )
    select count(*)::integer into _removed from gone;
  end if;

  select coalesce(max(m.position), -1) + 1 into _position
  from public.milestones m where m.user_id = _space;

  for _pm in
    select pm.* from public.path_milestones pm
    where pm.path_key = _path_key
      and not exists (
        select 1 from public.milestones m
        join public.path_milestones have on have.id = m.template_id
        where m.user_id = _space and have.key = pm.key
      )
    order by pm.chapter, pm.position
  loop
    insert into public.milestones (user_id, title, description, position, template_id)
    values (
      _space,
      coalesce(_pm.title ->> _locale, _pm.title ->> 'en'),
      coalesce(_pm.description ->> _locale, _pm.description ->> 'en'),
      _position,
      _pm.id
    )
    returning id into _milestone_id;

    insert into public.tasks (user_id, milestone_id, title, description, position, template_id)
    select
      _space, _milestone_id,
      coalesce(pt.title ->> _locale, pt.title ->> 'en'),
      coalesce(pt.description ->> _locale, pt.description ->> 'en'),
      pt.position - 1,
      pt.id
    from public.path_tasks pt
    where pt.path_milestone_id = _pm.id
    order by pt.position;

    _position := _position + 1;
    _added := _added + 1;
  end loop;

  update public.profiles set path_key = _path_key where id = _uid;

  return jsonb_build_object('path_key', _path_key, 'added', _added, 'removed', _removed);
end;
$function$;

-- evaluate_achievements
CREATE OR REPLACE FUNCTION public.evaluate_achievements()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if not public.is_space_owner(public.current_workspace_id())
     or (select p.mode from public.profiles p where p.id = _uid) is distinct from 'game' then
    return '[]'::jsonb;
  end if;
  return public.game_evaluate_achievements(_uid, public.game_timezone(_uid));
end;
$function$;

-- feedback_status
CREATE OR REPLACE FUNCTION public.feedback_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _rules jsonb := public.feedback_rules();
  _cap integer;
  _zone text;
  _created timestamptz;
  _last_feedback timestamptz;
  _snoozed timestamptz;
  _active integer;
  _records integer;
  _satisfaction timestamptz;
begin
  if _uid is null then
    return null;
  end if;
  _cap := greatest((_rules ->> 'min_records')::integer, 1);
  _zone := coalesce((select s.timezone from public.user_settings s where s.user_id = _uid), 'UTC');
  select p.created_at, p.feedback_last_at, p.nps_snoozed_until
  into _created, _last_feedback, _snoozed
  from public.profiles p where p.id = _uid;

  select count(distinct d) into _active
  from (
    select (s.started_at at time zone _zone)::date as d
    from public.app_sessions s
    where s.user_id = _uid and s.last_seen_at >= now() - interval '31 days'
    union
    select (s.last_seen_at at time zone _zone)::date
    from public.app_sessions s
    where s.user_id = _uid and s.last_seen_at >= now() - interval '31 days'
  ) days
  where d > (now() at time zone _zone)::date - 30;

  _records := least(_cap, (
    (select count(*) from (select 1 from public.deals d
      where d.created_by = _uid and not d.is_demo limit _cap) x)
    + (select count(*) from (select 1 from public.crm_tasks t
      where t.created_by = _uid and not t.is_demo limit _cap) x)
    + (select count(*) from (select 1 from public.tasks t
      where t.user_id = any ((select public.owned_spaces())::uuid[]) and not t.is_demo limit _cap) x)
    + (select count(*) from (select 1 from public.contacts c
      where c.created_by = _uid and not c.is_demo and c.deleted_at is null limit _cap) x)
    + (select count(*) from (select 1 from public.notes n
      where n.user_id = _uid and not n.is_demo and n.deleted_at is null limit _cap) x)
  )::integer);

  select max(r.created_at) into _satisfaction from public.satisfaction_responses r where r.user_id = _uid;

  return jsonb_build_object(
    'created_at', _created,
    'active_days', coalesce(_active, 0),
    'records', coalesce(_records, 0),
    'last_satisfaction_at', _satisfaction,
    'feedback_last_at', _last_feedback,
    'snoozed_until', _snoozed,
    'rules', _rules
  );
end;
$function$;

-- game_state
CREATE OR REPLACE FUNCTION public.game_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _mode text;
  _path text;
  _tz text;
  _total bigint;
  _level integer;
  _streak integer;
  _freeze boolean;
  _unlocked text[];
  _sections jsonb;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;

  select p.mode, p.path_key into _mode, _path from public.profiles p where p.id = _uid;
  _mode := coalesce(_mode, 'game');
  _tz := public.game_timezone(_uid);
  select coalesce(sum(e.xp), 0) into _total from public.xp_events e where e.user_id = _uid;
  _level := public.game_level_for_xp(_total);
  select g.streak, g.freeze_available into _streak, _freeze from public.game_streak(_uid, _tz) g;

  if _mode = 'tool' then
    select array_agg(d.key order by d.position) into _unlocked from public.unlock_definitions d;
  else
    select array_agg(distinct k) into _unlocked from (
      select u.key as k from public.unlocks u where u.user_id = _uid
      union
      select r.unlock_key from public.level_rewards r where r.level <= _level
    ) keys;
  end if;
  _unlocked := coalesce(_unlocked, '{}');

  select coalesce(jsonb_agg(jsonb_build_object(
    'key', d.key,
    'unlocked', d.key = any(_unlocked),
    'unlocked_at', u.unlocked_at,
    'seen_at', u.seen_at,
    'level', (select min(r.level) from public.level_rewards r where r.unlock_key = d.key),
    'milestone', (
      select jsonb_build_object('id', m.id, 'title', m.title, 'completed', m.completed_at is not null)
      from public.milestones m
      join public.path_milestones pm on pm.id = m.template_id
      where m.user_id = any ((select public.owned_spaces())::uuid[]) and pm.unlock_key = d.key
      order by m.position
      limit 1
    ),
    'template_title', (
      select pm.title from public.path_milestones pm
      where pm.path_key = _path and pm.unlock_key = d.key
      limit 1
    )
  ) order by d.position), '[]'::jsonb)
  into _sections
  from public.unlock_definitions d
  left join public.unlocks u on u.user_id = _uid and u.key = d.key
  where d.kind = 'section';

  return jsonb_build_object(
    'mode', _mode,
    'path_key', _path,
    'total_xp', _total,
    'level', _level,
    'level_xp', public.game_level_threshold(_level),
    'next_level_xp', case when _level >= 30 then null else public.game_level_threshold(_level + 1) end,
    'streak', _streak,
    'streak_freeze_available', _freeze,
    'unlocked', to_jsonb(_unlocked),
    'sections', _sections
  );
end;
$function$;

-- industry_insights
CREATE OR REPLACE FUNCTION public.industry_insights()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _ws uuid := public.current_workspace_id();
  _needed constant integer := 10;
  _meetings integer;
  _unlock public.unlocks;
  _open boolean;
  _industries jsonb := '[]'::jsonb;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if not (public.has_section_access(_ws, 'cold_calling', 'view')
          or public.has_section_access(_ws, 'contacts', 'view')) then
    raise exception 'section_access_denied' using errcode = 'insufficient_privilege';
  end if;

  select count(*)::integer into _meetings
  from public.contact_table_moves m
  join public.contact_tables t on t.id = m.to_table_id
  where m.user_id = _ws and t.system_key = 'meeting_scheduled';

  if _meetings >= _needed then
    insert into public.unlocks (user_id, key) values (_uid, 'best_industries')
    on conflict (user_id, key) do nothing;
  end if;
  select * into _unlock from public.unlocks where user_id = _uid and key = 'best_industries';

  -- Tool mode and a worker: open without the game's threshold.
  _open := _unlock.id is not null
    or public.is_space_owner(_ws) is not true
    or coalesce((select p.mode from public.profiles p where p.id = _uid), 'game') = 'tool';

  if _open then
    select coalesce(jsonb_agg(row_to_json(r) order by r.meetings::numeric / greatest(r.called, 1) desc, r.called desc), '[]'::jsonb)
    into _industries
    from (
      select
        min(c.generated_industry) as industry,
        count(*)::integer as contacts,
        count(*) filter (where exists (
          select 1 from public.contact_table_moves m
          join public.contact_tables t on t.id = m.from_table_id
          where m.contact_id = c.id and t.system_key = 'unreached'
        ))::integer as called,
        count(*) filter (where exists (
          select 1 from public.contact_table_moves m
          join public.contact_tables t on t.id = m.to_table_id
          where m.contact_id = c.id and t.system_key = 'meeting_scheduled'
        ))::integer as meetings
      from public.contacts c
      where c.user_id = _ws and c.generated_industry is not null
      group by lower(c.generated_industry)
      limit 50
    ) r;
  end if;

  return jsonb_build_object(
    'meetings', _meetings,
    'needed', _needed,
    -- Open without an unlock row: shown as unlocked and already seen, so the
    -- app neither locks the card nor celebrates it.
    'unlocked_at', case when _open then coalesce(_unlock.unlocked_at, now()) end,
    'seen_at', case when _unlock.id is not null then _unlock.seen_at when _open then now() end,
    'industries', _industries
  );
end;
$function$;

-- theme_available
CREATE OR REPLACE FUNCTION public.theme_available(_theme text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select _theme = 'gradus'
    or (auth.uid() is not null and public.is_space_owner(public.current_workspace_id()) is not true)
    or coalesce((select p.mode from public.profiles p where p.id = auth.uid()), 'game') = 'tool'
    or exists (
      select 1 from public.unlocks u where u.user_id = auth.uid() and u.key = 'theme_' || _theme
    )
    or exists (
      select 1 from public.level_rewards r
      where r.unlock_key = 'theme_' || _theme
        and r.level <= public.game_level_for_xp(
          (select coalesce(sum(e.xp), 0) from public.xp_events e where e.user_id = auth.uid())::bigint
        )
    );
$function$;

-- tutorial_delete_demo
CREATE OR REPLACE FUNCTION public.tutorial_delete_demo()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _space uuid := public.current_workspace_id();
  _deals uuid[];
  _contacts uuid[];
  _count integer;
  _total integer := 0;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if public.is_space_owner(_space) is not true then
    raise exception 'tutorial_owner_only' using errcode = 'insufficient_privilege';
  end if;

  perform pg_advisory_xact_lock(hashtext('tutorial_demo:' || _uid::text));

  select coalesce(array_agg(d.id), '{}') into _deals
  from public.deals d where d.user_id = _space and d.is_demo;
  select coalesce(array_agg(c.id), '{}') into _contacts
  from public.contacts c where c.user_id = _space and c.is_demo;

  delete from public.invoices i
  where i.user_id = _space and i.status = 'draft'
    and (i.deal_id = any(_deals) or i.contact_id = any(_contacts));

  delete from public.calendar_events e
  where e.user_id = _space and e.source <> 'deal_deadline'
    and (
      e.is_demo
      or (e.deal_id = any(_deals) and (e.contact_id is null or e.contact_id = any(_contacts)))
      or (e.contact_id = any(_contacts) and e.deal_id is null)
    );
  get diagnostics _count = row_count;
  _total := _total + _count;

  delete from public.crm_tasks t where t.user_id = _space and t.is_demo;
  get diagnostics _count = row_count;
  _total := _total + _count;

  delete from public.deals d where d.user_id = _space and d.is_demo;
  get diagnostics _count = row_count;
  _total := _total + _count;

  delete from public.contacts c where c.user_id = _space and c.is_demo;
  get diagnostics _count = row_count;
  _total := _total + _count;

  delete from public.tasks t where t.user_id = _space and t.is_demo and t.parent_task_id is null;
  delete from public.tasks t where t.user_id = _space and t.is_demo;
  delete from public.milestones m where m.user_id = _space and m.is_demo;
  get diagnostics _count = row_count;
  _total := _total + _count;

  delete from public.notes n where n.user_id = _uid and n.is_demo;
  get diagnostics _count = row_count;
  _total := _total + _count;

  return jsonb_build_object('deleted', _total);
end;
$function$;

-- tutorial_seed_demo
CREATE OR REPLACE FUNCTION public.tutorial_seed_demo(_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _space uuid := public.current_workspace_id();
  _now timestamptz := now();
  _item jsonb;
  _child jsonb;
  _id uuid;
  _contacts uuid[] := '{}';
  _stage uuid;
  _deal uuid;
  _milestone uuid;
  _task uuid;
  _note uuid;
  _currency text;
  _position integer := 0;
  _child_position integer;
  _due timestamptz;
  _starts timestamptz;
  _value numeric;
  _close date;
  _content jsonb;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if public.is_space_owner(_space) is not true then
    raise exception 'tutorial_owner_only' using errcode = 'insufficient_privilege';
  end if;
  if _payload is null or jsonb_typeof(_payload) <> 'object' or octet_length(_payload::text) > 200000 then
    raise exception 'tutorial_payload_invalid' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtext('tutorial_demo:' || _uid::text));

  -- Samples a worker's tutorial put into this company are theirs, not the owner's (30.2).
  if exists (select 1 from public.contacts c where c.user_id = _space and c.is_demo
               and not exists (select 1 from public.tutorial_demo_rows r where r.kind = 'contacts' and r.row_id = c.id))
     or exists (select 1 from public.deals d where d.user_id = _space and d.is_demo
               and not exists (select 1 from public.tutorial_demo_rows r where r.kind = 'deals' and r.row_id = d.id))
     or exists (select 1 from public.milestones m where m.user_id = _space and m.is_demo
               and not exists (select 1 from public.tutorial_demo_rows r where r.kind = 'milestones' and r.row_id = m.id))
     or exists (select 1 from public.notes n where n.user_id = _uid and n.is_demo
               and not exists (select 1 from public.tutorial_demo_rows r where r.kind = 'notes' and r.row_id = n.id))
  then
    return jsonb_build_object(
      'created', false,
      'seeded_at', coalesce(
        (select min(c.created_at) from public.contacts c where c.user_id = _space and c.is_demo
           and not exists (select 1 from public.tutorial_demo_rows r where r.kind = 'contacts' and r.row_id = c.id)),
        (select min(m.created_at) from public.milestones m where m.user_id = _space and m.is_demo
           and not exists (select 1 from public.tutorial_demo_rows r where r.kind = 'milestones' and r.row_id = m.id)),
        _now
      )
    );
  end if;

  select coalesce(s.currency, 'CZK') into _currency from public.user_settings s where s.user_id = _space;
  _currency := coalesce(_currency, 'CZK');

  -- Contacts
  for _item in
    select value from jsonb_array_elements(
      case when jsonb_typeof(_payload -> 'contacts') = 'array' then _payload -> 'contacts' else '[]'::jsonb end
    ) limit 3
  loop
    insert into public.contacts (user_id, first_name, last_name, company_name, email, city, source, is_demo)
    values (
      _space,
      public.tutorial_text(_item -> 'first_name', 100),
      public.tutorial_text(_item -> 'last_name', 100),
      public.tutorial_text(_item -> 'company_name', 200),
      public.tutorial_text(_item -> 'email', 200),
      public.tutorial_text(_item -> 'city', 100),
      'manual',
      true
    )
    returning id into _id;
    _contacts := _contacts || _id;
  end loop;

  -- The deal, on the first stage that is neither won nor lost
  select st.id into _stage
  from public.pipeline_stages st
  where st.user_id = _space and not st.is_won and not st.is_lost
  order by st.position
  limit 1;
  if _stage is not null and public.tutorial_text(_payload #> '{deal,title}', 200) is not null then
    _value := case when jsonb_typeof(_payload #> '{deal,value}') = 'number'
      then least(greatest((_payload #>> '{deal,value}')::numeric, 0), 1000000000) end;
    begin
      _close := (_payload #>> '{deal,expected_close_date}')::date;
    exception when others then
      _close := null;
    end;
    if _close is not null and abs(_close - current_date) > 365 then
      _close := null;
    end if;
    insert into public.deals (
      user_id, stage_id, title, value, currency, expected_close_date, contact_id,
      created_by, assignee_id, position, is_demo
    )
    values (
      _space, _stage, public.tutorial_text(_payload #> '{deal,title}', 200), _value, _currency, _close,
      _contacts[1], _uid, _uid,
      coalesce((select max(d.position) + 1 from public.deals d where d.user_id = _space and d.stage_id = _stage), 0),
      true
    )
    returning id into _deal;
  end if;

  -- The milestone with its tasks
  if public.tutorial_text(_payload #> '{milestone,title}', 200) is not null then
    insert into public.milestones (user_id, title, description, category, position, is_demo)
    values (
      _space,
      public.tutorial_text(_payload #> '{milestone,title}', 200),
      public.tutorial_text(_payload #> '{milestone,description}', 2000),
      'work',
      coalesce((select max(m.position) + 1 from public.milestones m where m.user_id = _space), 0),
      true
    )
    returning id into _milestone;

    for _item in
      select value from jsonb_array_elements(
        case when jsonb_typeof(_payload #> '{milestone,tasks}') = 'array'
          then _payload #> '{milestone,tasks}' else '[]'::jsonb end
      ) limit 5
    loop
      continue when public.tutorial_text(_item -> 'title', 200) is null;
      insert into public.tasks (user_id, milestone_id, title, status, position, is_demo)
      values (_space, _milestone, public.tutorial_text(_item -> 'title', 200), 'todo', _position, true)
      returning id into _task;
      _position := _position + 1;
      _child_position := 0;
      for _child in
        select value from jsonb_array_elements(
          case when jsonb_typeof(_item -> 'children') = 'array' then _item -> 'children' else '[]'::jsonb end
        ) limit 3
      loop
        continue when public.tutorial_text(_child, 200) is null;
        insert into public.tasks (user_id, milestone_id, parent_task_id, title, status, position, is_demo)
        values (_space, _milestone, _task, public.tutorial_text(_child, 200), 'todo', _child_position, true);
        _child_position := _child_position + 1;
      end loop;
    end loop;
  end if;

  -- Sales tasks: the first on the deal, the next on the second contact
  _position := 0;
  for _item in
    select value from jsonb_array_elements(
      case when jsonb_typeof(_payload -> 'crm_tasks') = 'array' then _payload -> 'crm_tasks' else '[]'::jsonb end
    ) limit 2
  loop
    _due := public.tutorial_instant(_item -> 'due_at');
    _position := _position + 1;
    continue when _due is null or public.tutorial_text(_item -> 'title', 200) is null;
    continue when (_position = 1 and _deal is null) or (_position = 2 and _contacts[2] is null);
    insert into public.crm_tasks (
      user_id, title, due_at, duration_minutes, assignee_id, created_by, deal_id, contact_id, is_demo
    )
    values (
      _space,
      public.tutorial_text(_item -> 'title', 200),
      _due,
      case when jsonb_typeof(_item -> 'duration_minutes') = 'number'
        then least(greatest((_item ->> 'duration_minutes')::integer, 1), 1440) else 15 end,
      _uid,
      _uid,
      case when _position = 1 then _deal end,
      case when _position = 2 then _contacts[2] end,
      true
    );
  end loop;

  -- The meeting with the first contact about the deal
  _starts := public.tutorial_instant(_payload #> '{meeting,starts_at}');
  if _starts is not null and public.tutorial_text(_payload #> '{meeting,title}', 200) is not null then
    insert into public.calendar_events (
      user_id, actor_id, title, kind, starts_at, ends_at, all_day, contact_id, deal_id, is_demo
    )
    values (
      _space, _uid, public.tutorial_text(_payload #> '{meeting,title}', 200), 'meeting',
      _starts, _starts + interval '1 hour', false, _contacts[1], _deal, true
    );
  end if;

  -- The note (a text note: a Tiptap document)
  _content := _payload #> '{note,content}';
  if public.tutorial_text(_payload #> '{note,title}', 200) is not null
     and jsonb_typeof(_content) = 'object' and _content ->> 'type' = 'doc'
  then
    insert into public.notes (user_id, title, content, content_text, kind, is_demo)
    values (
      _uid,
      public.tutorial_text(_payload #> '{note,title}', 200),
      _content,
      left(coalesce(_payload #>> '{note,content_text}', ''), 100000),
      'text',
      true
    )
    returning id into _note;
  end if;

  return jsonb_build_object(
    'created', true,
    'seeded_at', _now,
    'contacts', to_jsonb(_contacts),
    'deal', _deal,
    'milestone', _milestone,
    'note', _note
  );
end;
$function$;

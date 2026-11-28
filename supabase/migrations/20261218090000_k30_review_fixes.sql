-- Review of phase 30 (K30), third pass. Only additions: functions replaced
-- with the same signatures, policies replaced with narrower ones, a new
-- trigger and an index. No one-off cleanup here (CLAUDE.md): shares made to
-- members who left before this migration stay in the table and would come
-- back with them; they are listed in the summary of K30.
--
--   * calendar_events_share_guard / calendar_shared_event_save: once an event
--     is in someone else's calendar, only that calendar's person turns
--     "private" on or off; whoever wrote it there cannot override them.
--   * calendar_events_private_*: the maker of an event in someone else's
--     calendar no longer reads a private one through the table (it is
--     coalesce(calendar_owner_id, actor_id, user_id) alone, as the feed and
--     Grady's admin reads in levels.ts).
--   * memberships: a member who leaves or is removed loses the calendar shares
--     made to them in that company, so they do not come back with them.
--   * calendar_meeting_create: at most 300 invited people a day per account
--     (calendar_meeting_limit), so nobody floods the bells and calendars.
--   * tutorial_seed_worker_demo: samples only where the worker may create.


-- 1. Private: only the calendar's person decides once it is someone else's
create or replace function public.calendar_events_share_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_client_request() then
    if tg_op = 'INSERT' then
      new.calendar_owner_id := auth.uid();
    else
      new.calendar_owner_id := old.calendar_owner_id;
      -- The person of the calendar: the one it is in, else its maker, else
      -- the space. Whoever wrote an event into someone else's calendar does
      -- not override that person's "private".
      if new.private is distinct from old.private
         and auth.uid() is distinct from coalesce(old.calendar_owner_id, old.actor_id, old.user_id) then
        new.private := old.private;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.calendar_events_share_guard() from public, anon, authenticated;

drop policy if exists "calendar_events_private_select" on public.calendar_events;
drop policy if exists "calendar_events_private_update" on public.calendar_events;
drop policy if exists "calendar_events_private_delete" on public.calendar_events;

create policy "calendar_events_private_select" on public.calendar_events
  as restrictive for select to authenticated
  using (
    coalesce(calendar_owner_id, actor_id, user_id) = (select auth.uid())
    or (actor_id = (select auth.uid()) and (calendar_owner_id is null or calendar_owner_id = actor_id))
    or (not private and (source <> 'external' or not public.calendar_event_from_private_calendar(id)))
  );
create policy "calendar_events_private_update" on public.calendar_events
  as restrictive for update to authenticated
  using (
    coalesce(calendar_owner_id, actor_id, user_id) = (select auth.uid())
    or (actor_id = (select auth.uid()) and (calendar_owner_id is null or calendar_owner_id = actor_id))
    or (not private and (source <> 'external' or not public.calendar_event_from_private_calendar(id)))
  );
create policy "calendar_events_private_delete" on public.calendar_events
  as restrictive for delete to authenticated
  using (
    coalesce(calendar_owner_id, actor_id, user_id) = (select auth.uid())
    or (actor_id = (select auth.uid()) and (calendar_owner_id is null or calendar_owner_id = actor_id))
    or (not private and (source <> 'external' or not public.calendar_event_from_private_calendar(id)))
  );

-- Writing into someone else's calendar: "private" is chosen when the event is
-- made; afterwards it is the calendar's person's, never the writer's.
create or replace function public.calendar_shared_event_save(
  _space uuid,
  _owner uuid,
  _event uuid,
  _title text,
  _kind text,
  _starts timestamptz,
  _ends timestamptz,
  _all_day boolean,
  _description text default null,
  _private boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _title_clean text := btrim(coalesce(_title, ''));
  _row public.calendar_events%rowtype;
  _id uuid;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not public.is_space_member(_space) or _owner is null or _owner = _uid
    or not exists (
      select 1 from public.calendar_share_levels_of(_space, _owner, _uid) l
      where l.source = 'gradus' and l.level = 'write'
    ) then
    raise exception 'calendar_write_denied' using errcode = '42501';
  end if;
  if char_length(_title_clean) not between 1 and 120
    or _kind not in ('meeting', 'task', 'deadline')
    or _starts is null
    or (not coalesce(_all_day, false) and (_ends is null or _ends <= _starts))
    or (_ends is not null and _ends < _starts)
    or char_length(coalesce(_description, '')) > 2000 then
    raise exception 'calendar_event_invalid' using errcode = 'P0001';
  end if;

  if _event is null then
    insert into public.calendar_events (
      user_id, actor_id, calendar_owner_id, title, kind, starts_at, ends_at, all_day,
      description, source, private)
    values (
      _space, _uid, _owner, _title_clean, _kind::public.calendar_event_kind, _starts, _ends,
      coalesce(_all_day, false), nullif(btrim(coalesce(_description, '')), ''), 'manual',
      coalesce(_private, false))
    returning id into _id;
    return _id;
  end if;

  select * into _row from public.calendar_events e where e.id = _event for update;
  if _row.id is null or _row.user_id <> _space
    or coalesce(_row.calendar_owner_id, _row.actor_id, _row.user_id) <> _owner then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if _row.source <> 'manual'
    or (public.calendar_event_is_private(_row.id, _row.private, _row.source) and _row.actor_id is distinct from _uid) then
    raise exception 'calendar_write_denied' using errcode = '42501';
  end if;
  update public.calendar_events set
    title = _title_clean,
    kind = _kind::public.calendar_event_kind,
    starts_at = _starts,
    ends_at = _ends,
    all_day = coalesce(_all_day, false),
    description = nullif(btrim(coalesce(_description, '')), '')
    -- private stays: the caller is never the calendar's person here (_owner <> _uid).
  where id = _row.id;
  return _row.id;
end;
$$;
revoke execute on function public.calendar_shared_event_save(
  uuid, uuid, uuid, text, text, timestamptz, timestamptz, boolean, text, boolean) from public, anon;
grant execute on function public.calendar_shared_event_save(
  uuid, uuid, uuid, text, text, timestamptz, timestamptz, boolean, text, boolean) to authenticated;


-- 2. Leaving a company ends the shares made to the one who leaves
create or replace function public.memberships_drop_calendar_shares()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'worker' and new.status in ('left', 'removed')
     and old.status is distinct from new.status then
    delete from public.calendar_shares s
    where s.space_id = new.space_id and s.target_kind = 'member' and s.target_user_id = new.user_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.memberships_drop_calendar_shares() from public, anon, authenticated;

drop trigger if exists memberships_drop_calendar_shares on public.memberships;
create trigger memberships_drop_calendar_shares
  after update of status on public.memberships
  for each row execute function public.memberships_drop_calendar_shares();


-- 3. Meetings with people: at most 300 invited a day per account
create index if not exists calendar_event_attendees_inviter_idx
  on public.calendar_event_attendees (invited_by, created_at);

create or replace function public.calendar_meeting_create(
  _space uuid,
  _title text,
  _starts timestamptz,
  _ends timestamptz,
  _attendees uuid[],
  _description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
    or not (_space = _uid or _space = any (public.permitted_spaces('calendar', 'create'))) then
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
$$;
revoke execute on function public.calendar_meeting_create(uuid, text, timestamptz, timestamptz, uuid[], text)
  from public, anon;
grant execute on function public.calendar_meeting_create(uuid, text, timestamptz, timestamptz, uuid[], text)
  to authenticated;


-- 4. A worker's tutorial samples only where they may create them
create or replace function public.tutorial_seed_worker_demo(_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _space uuid := public.tutorial_worker_space();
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
  _target_deal uuid;
  _target_contact uuid;
  _sections text[] := '{}';
  -- Only where they may write themselves (K30): seeing a section is not enough.
  _contacts_open boolean := public.has_permission(_space, 'contacts', 'create')
    or public.has_permission(_space, 'cold_calling', 'call');
  _pipeline_open boolean := public.has_permission(_space, 'pipeline', 'create');
  _milestones_open boolean := public.has_section_access(_space, 'milestones', 'edit');
  _calendar_open boolean := public.has_permission(_space, 'calendar', 'create');
  _tasks_open boolean := public.has_permission(_space, 'tasks', 'create');
begin
  if _payload is null or jsonb_typeof(_payload) <> 'object' or octet_length(_payload::text) > 200000 then
    raise exception 'tutorial_payload_invalid' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtext('tutorial_demo:' || _space::text || ':' || _uid::text));

  if exists (
    select 1 from public.tutorial_demo_rows r
    where r.space_id = _space and r.user_id = _uid and (
      (r.kind = 'contacts' and exists (select 1 from public.contacts c where c.id = r.row_id))
      or (r.kind = 'deals' and exists (select 1 from public.deals d where d.id = r.row_id))
      or (r.kind = 'milestones' and exists (select 1 from public.milestones m where m.id = r.row_id))
      or (r.kind = 'notes' and exists (select 1 from public.notes n where n.id = r.row_id))
    )
  ) then
    return jsonb_build_object(
      'created', false,
      'seeded_at', coalesce(
        (select min(r.created_at) from public.tutorial_demo_rows r where r.space_id = _space and r.user_id = _uid),
        _now
      )
    );
  end if;
  -- What is left of an earlier run (the owner deleted the samples) is forgotten.
  delete from public.tutorial_demo_rows r where r.space_id = _space and r.user_id = _uid;

  select s.currency into _currency from public.user_settings s where s.user_id = _space;
  _currency := coalesce(_currency, 'CZK');

  -- Contacts, where Contacts or Cold Calling is open to them
  if _contacts_open then
    _sections := array_append(_sections, 'contacts');
    for _item in
      select value from jsonb_array_elements(
        case when jsonb_typeof(_payload -> 'contacts') = 'array' then _payload -> 'contacts' else '[]'::jsonb end
      ) limit 3
    loop
      insert into public.contacts (user_id, first_name, last_name, company_name, email, city, source, created_by, is_demo)
      values (
        _space,
        public.tutorial_text(_item -> 'first_name', 100),
        public.tutorial_text(_item -> 'last_name', 100),
        public.tutorial_text(_item -> 'company_name', 200),
        public.tutorial_text(_item -> 'email', 200),
        public.tutorial_text(_item -> 'city', 100),
        'manual',
        _uid,
        true
      )
      returning id into _id;
      _contacts := _contacts || _id;
      insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'contacts', _id);
    end loop;
  end if;

  -- A deal they are on, on the company's first open stage
  if _pipeline_open then
    select st.id into _stage
    from public.pipeline_stages st
    where st.user_id = _space and not st.is_won and not st.is_lost
    order by st.position
    limit 1;
  end if;
  if _stage is not null and public.tutorial_text(_payload #> '{deal,title}', 200) is not null then
    _sections := array_append(_sections, 'pipeline');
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
    insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'deals', _deal);
  end if;

  -- The milestone with its tasks, where Milestones are open to them
  if _milestones_open and public.tutorial_text(_payload #> '{milestone,title}', 200) is not null then
    _sections := array_append(_sections, 'milestones');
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
    insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'milestones', _milestone);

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
      insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'tasks', _task);
      _position := _position + 1;
      _child_position := 0;
      for _child in
        select value from jsonb_array_elements(
          case when jsonb_typeof(_item -> 'children') = 'array' then _item -> 'children' else '[]'::jsonb end
        ) limit 3
      loop
        continue when public.tutorial_text(_child, 200) is null;
        insert into public.tasks (user_id, milestone_id, parent_task_id, title, status, position, is_demo)
        values (_space, _milestone, _task, public.tutorial_text(_child, 200), 'todo', _child_position, true)
        returning id into _id;
        insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'tasks', _id);
        _child_position := _child_position + 1;
      end loop;
    end loop;
  end if;

  -- Sales tasks given to them: the first on the deal (else the first contact), the next on the second contact
  _position := 0;
  for _item in
    select value from jsonb_array_elements(
      case when _tasks_open and jsonb_typeof(_payload -> 'crm_tasks') = 'array'
        then _payload -> 'crm_tasks' else '[]'::jsonb end
    ) limit 2
  loop
    _due := public.tutorial_instant(_item -> 'due_at');
    _position := _position + 1;
    _target_deal := case when _position = 1 then _deal end;
    _target_contact := case
      when _position = 1 and _deal is null then _contacts[1]
      when _position = 2 then _contacts[2]
    end;
    continue when _due is null or public.tutorial_text(_item -> 'title', 200) is null;
    continue when _target_deal is null and _target_contact is null;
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
      _target_deal,
      _target_contact,
      true
    )
    returning id into _id;
    insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'crm_tasks', _id);
  end loop;

  -- Their meeting, where the Calendar is open to them
  _starts := public.tutorial_instant(_payload #> '{meeting,starts_at}');
  if _calendar_open and _starts is not null and public.tutorial_text(_payload #> '{meeting,title}', 200) is not null then
    _sections := array_append(_sections, 'calendar');
    insert into public.calendar_events (
      user_id, actor_id, title, kind, starts_at, ends_at, all_day, contact_id, deal_id, is_demo
    )
    values (
      _space, _uid, public.tutorial_text(_payload #> '{meeting,title}', 200), 'meeting',
      _starts, _starts + interval '1 hour', false, _contacts[1], _deal, true
    )
    returning id into _id;
    insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'calendar_events', _id);
  end if;

  -- Their own note in the company
  _content := _payload #> '{note,content}';
  if public.tutorial_text(_payload #> '{note,title}', 200) is not null
     and jsonb_typeof(_content) = 'object' and _content ->> 'type' = 'doc'
  then
    insert into public.notes (user_id, space_id, title, content, content_text, kind, is_demo)
    values (
      _uid,
      _space,
      public.tutorial_text(_payload #> '{note,title}', 200),
      _content,
      left(coalesce(_payload #>> '{note,content_text}', ''), 100000),
      'text',
      true
    )
    returning id into _note;
    insert into public.tutorial_demo_rows (space_id, user_id, kind, row_id) values (_space, _uid, 'notes', _note);
  end if;

  return jsonb_build_object(
    'created', true,
    'seeded_at', _now,
    'sections', to_jsonb(_sections),
    'contacts', to_jsonb(_contacts),
    'deal', _deal,
    'milestone', _milestone,
    'note', _note
  );
end;
$$;
revoke execute on function public.tutorial_seed_worker_demo(jsonb) from public, anon;
grant execute on function public.tutorial_seed_worker_demo(jsonb) to authenticated;

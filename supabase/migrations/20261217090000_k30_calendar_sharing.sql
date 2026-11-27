-- =============================================================================
-- K30 review of 30.3 calendar sharing: a private event stays private
--
--   * calendar_event_people: the owner of a space no longer reads the people
--     of someone else's private meeting (only its person, its maker, the
--     invited and, for events that are not private, whoever may see them).
--   * Rewards never copy the title of a private meeting into a reward line
--     (reward_on_calendar_event, reward_run_monthly) nor show it in the reward
--     history; turning an event private clears the copies already made.
--   * calendar_share_upsert: sharing, removing and sharing again tells the
--     same people in the bell at most once a day.
-- Additive: replaced functions only.
-- =============================================================================

create or replace function public.calendar_event_people(_event uuid)
returns table (user_id uuid, name text, avatar_url text, status text)
language sql
stable
security definer
set search_path = ''
as $$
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
                   and (e.user_id = auth.uid()
                        or e.user_id = any (public.permitted_spaces('calendar', 'view_all'))))))
    )
  order by lower(coalesce(m.name, ''))
  limit 31;
$$;
revoke execute on function public.calendar_event_people(uuid) from public, anon;
grant execute on function public.calendar_event_people(uuid) to authenticated;

create or replace function public.calendar_events_private_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.private and not coalesce(old.private, false) then
    update public.activity_log set summary = summary - 'title'
    where object_kind = 'event' and object_id = new.id and summary ? 'title';
    update public.reward_entries set note = null
    where source_kind = 'calendar_event' and source_id = new.id and note is not null;
  end if;
  return new;
end;
$$;
revoke execute on function public.calendar_events_private_activity() from public, anon, authenticated;

create or replace function public.calendar_share_upsert(
  _space uuid,
  _owner uuid,
  _target_kind text,
  _target uuid,
  _level text,
  _calendars text[],
  _notify boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _existing public.calendar_shares%rowtype;
  _id uuid;
  _recipients uuid[];
begin
  select * into _existing from public.calendar_shares s
  where s.space_id = _space and s.user_id = _owner and s.target_kind = _target_kind
    and coalesce(s.target_user_id, s.group_id, '00000000-0000-0000-0000-000000000000'::uuid)
      = coalesce(_target, '00000000-0000-0000-0000-000000000000'::uuid)
  for update;

  if _existing.id is not null then
    update public.calendar_shares
    set level = _level, calendars = coalesce(_calendars, _existing.calendars)
    where id = _existing.id;
    return _existing.id;
  end if;

  insert into public.calendar_shares (space_id, user_id, target_kind, target_user_id, group_id, level, calendars)
  values (
    _space, _owner, _target_kind,
    case when _target_kind = 'member' then _target end,
    case when _target_kind = 'group' then _target end,
    _level, coalesce(_calendars, array['gradus'])
  )
  returning id into _id;

  if _notify then
    select coalesce(array_agg(distinct x.u), '{}') into _recipients from (
      select _target as u where _target_kind = 'member'
      union all
      select w.user_id from public.worker_group_members gm
      join public.workers w on w.id = gm.worker_id and w.status = 'active' and w.user_id is not null
      where _target_kind = 'group' and gm.group_id = _target
      union all
      select a.user_id from public.active_members(_space) a where _target_kind = 'space'
    ) x
    where x.u is not null and x.u <> _owner and public.space_member_of(_space, x.u)
      -- Sharing, removing and sharing again is one line in the bell a day.
      and not exists (
        select 1 from public.account_notifications n
        where n.user_id = x.u and n.kind = 'calendar_shared' and n.space_id = _space
          and n.actor_id = _owner and n.created_at > now() - interval '1 day'
      );

    insert into public.account_notifications (user_id, kind, space_id, actor_id)
    select r, 'calendar_shared', _space, _owner from unnest(_recipients[1:500]) as r;
  end if;
  return _id;
end;
$$;
revoke execute on function public.calendar_share_upsert(uuid, uuid, text, uuid, text, text[], boolean)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Rewards: no title of a private meeting (as in 20261205090000, one line each)
-- -----------------------------------------------------------------------------

create or replace function public.reward_history(_worker uuid, _days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _account uuid;
  _since timestamptz;
  _zone text;
  _owner boolean;
  _contacts boolean;
  _pipeline boolean;
  _calendar boolean;
  _finance boolean;
  _out jsonb := '[]'::jsonb;
begin
  select w.owner_id, w.user_id into _space, _account from public.workers w where w.id = _worker;
  if _space is null or not public.reward_can_manage(_space, _worker) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;
  _since := now() - make_interval(days => least(greatest(coalesce(_days, 30), 1), 90));
  _zone := public.reward_zone(_space);
  _owner := _space = auth.uid();
  _contacts := _owner or public.has_section_access(_space, 'contacts', 'view')
    or public.has_section_access(_space, 'cold_calling', 'view');
  _pipeline := _owner or public.has_section_access(_space, 'pipeline', 'view');
  _calendar := _owner or public.has_section_access(_space, 'calendar', 'view');
  _finance := _owner or public.has_section_access(_space, 'finance', 'view');

  -- Hours and the month need no account.
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'time.hour', 'at', s.ended_at, 'source_kind', 'work_session',
      'source_id', s.id, 'subject_id', null, 'did', true, 'on_record', true,
      'units', round(extract(epoch from s.ended_at - s.started_at) / 3600.0, 4)))
    from (select * from public.work_sessions s
          where s.worker_id = _worker and s.ended_at >= _since order by s.ended_at limit 1000) s
  ), '[]'::jsonb);
  _out := _out || jsonb_build_array(jsonb_build_object('event', 'time.month', 'at', now(),
    'source_kind', 'month', 'source_id', md5(_worker::text || to_char(now(), 'YYYY-MM'))::uuid,
    'subject_id', null, 'did', true, 'on_record', true));
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'task.done', 'at', t.completed_at, 'source_kind', 'worker_task',
      'source_id', t.id, 'subject_id', t.id, 'did', true, 'on_record', true, 'task_kind', 'worker_task',
      'on_time', t.due_date is null or (t.completed_at at time zone _zone)::date <= t.due_date,
      'priced', t.reward_amount is not null, 'price', t.reward_amount, 'price_currency', t.reward_currency,
      'note', t.title))
    from (select * from public.worker_tasks t
          where t.worker_id = _worker and t.status = 'done' and t.completed_at >= _since
          order by t.completed_at limit 1000) t
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'milestone.done', 'at', m.completed_at, 'source_kind', 'milestone',
      'source_id', m.id, 'subject_id', m.id, 'did', false, 'on_record', true, 'note', m.title))
    from (select * from public.milestones m
          where m.user_id = _space and m.reward_worker_id = _worker and m.status = 'completed'
            and m.completed_at >= _since order by m.completed_at limit 1000) m
  ), '[]'::jsonb);
  if _account is null then
    return _out;
  end if;

  -- Cold Calling: moves of contacts the worker moved (and their moves back), meetings from calls.
  _out := _out || coalesce((
    select jsonb_agg(x order by x ->> 'at')
    from (
      select jsonb_build_object('event', 'contact.moved', 'at', m.created_at, 'source_kind', 'contact_move',
        'source_id', m.id, 'subject_id', m.contact_id, 'did', m.actor_id = _account,
        'on_record', m.actor_id = _account, 'from_id', m.from_table_id, 'to_id', m.to_table_id,
        'tags', to_jsonb(c.tags),
        'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                  nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end) as x
      from public.contact_table_moves m
      join public.contacts c on c.id = m.contact_id
      where m.user_id = _space and m.created_at >= _since and m.source is distinct from 'scheduler'
        and m.contact_id in (
          select m2.contact_id from public.contact_table_moves m2
          where m2.user_id = _space and m2.actor_id = _account and m2.created_at >= _since)
      order by m.created_at
      limit 1000
    ) q
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'meeting.booked', 'at', m.created_at, 'source_kind', 'contact_move',
        'source_id', m.id, 'subject_id', m.contact_id, 'via', 'calls',
        'did', m.actor_id = _account, 'on_record', m.actor_id = _account,
        'undo', coalesce(tf.system_key = 'meeting_scheduled', false) and tt.system_key is distinct from 'meeting_scheduled',
        'tags', to_jsonb(c.tags),
        'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                  nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end) as x
      from public.contact_table_moves m
      join public.contacts c on c.id = m.contact_id
      left join public.contact_tables tf on tf.id = m.from_table_id
      left join public.contact_tables tt on tt.id = m.to_table_id
      where m.user_id = _space and m.created_at >= _since and m.source is distinct from 'scheduler'
        and (tt.system_key = 'meeting_scheduled' or tf.system_key = 'meeting_scheduled')
        and m.contact_id in (
          select m2.contact_id from public.contact_table_moves m2
          where m2.user_id = _space and m2.actor_id = _account and m2.created_at >= _since)
      order by m.created_at
      limit 1000
    ) q
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'call.logged', 'at', a.created_at, 'source_kind', 'activity',
      'source_id', a.id, 'subject_id', a.contact_id, 'did', true, 'on_record', true, 'tags', to_jsonb(c.tags),
      'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end))
    from (select * from public.contact_activities a
          where a.user_id = _space and a.actor_id = _account and a.type = 'call' and a.created_at >= _since
          order by a.created_at limit 1000) a
    join public.contacts c on c.id = a.contact_id
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'contact.created', 'at', c.created_at, 'source_kind', 'contact',
      'source_id', c.id, 'subject_id', c.id, 'did', true, 'on_record', true, 'tags', to_jsonb(c.tags),
      'has_phone', nullif(btrim(coalesce(c.phone, '')), '') is not null,
      'has_email', nullif(btrim(coalesce(c.email, '')), '') is not null,
      'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end))
    from (select * from public.contacts c
          where c.user_id = _space and c.created_by = _account and c.created_at >= _since
            and not c.is_demo and c.deleted_at is null
          order by c.created_at limit 1000) c
  ), '[]'::jsonb);

  -- Meetings: the scheduler, the calendar.
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'meeting.booked', 'at', b.confirmed_at, 'source_kind', 'booking',
          'source_id', b.id, 'subject_id', b.id, 'via', 'scheduler', 'did', true, 'on_record', true,
          'note', case when _calendar then b.guest_company end) as x
      from public.bookings b
      where b.space_id = _space and b.host_user_id = _account and b.status = 'confirmed'
        and b.confirmed_at >= _since
      union all
      select jsonb_build_object('event', 'booking.received', 'at', b.created_at, 'source_kind', 'booking',
          'source_id', b.id, 'subject_id', b.id, 'did', true, 'on_record', true,
          'note', case when _calendar then b.guest_company end)
      from public.bookings b
      where b.space_id = _space and b.host_user_id = _account and b.status in ('pending', 'confirmed')
        and b.created_at >= _since
      union all
      select jsonb_build_object('event', 'meeting.held', 'at', b.ends_at, 'source_kind', 'booking',
          'source_id', b.id, 'subject_id', b.id, 'via', 'scheduler', 'did', true, 'on_record', true,
          'note', case when _calendar then b.guest_company end)
      from public.bookings b
      where b.space_id = _space and b.host_user_id = _account and b.status = 'confirmed'
        and b.no_show_at is null and b.ends_at >= _since and b.ends_at < now()
      union all
      select jsonb_build_object('event', 'meeting.booked', 'at', e.created_at, 'source_kind', 'calendar_event',
          'source_id', e.id, 'subject_id', coalesce(e.contact_id, e.id), 'via', 'calendar',
          'did', true, 'on_record', true, 'note', case when _calendar and not e.private then e.title end)
      from public.calendar_events e
      where e.user_id = _space and e.actor_id = _account and e.kind = 'meeting' and e.source = 'manual'
        and not e.is_demo and e.created_at >= _since
      union all
      select jsonb_build_object('event', 'meeting.held', 'at', coalesce(e.ends_at, e.starts_at + interval '1 hour'),
          'source_kind', 'calendar_event', 'source_id', e.id, 'subject_id', e.id, 'via', 'calendar',
          'did', true, 'on_record', true, 'note', case when _calendar and not e.private then e.title end)
      from public.calendar_events e
      where e.user_id = _space and e.actor_id = _account and e.kind = 'meeting'
        and e.source in ('manual', 'contact_move') and not e.is_demo and not e.all_day
        and coalesce(e.ends_at, e.starts_at + interval '1 hour') >= _since
        and coalesce(e.ends_at, e.starts_at + interval '1 hour') < now()
      limit 1000
    ) q
  ), '[]'::jsonb);

  -- Pipeline: moves between stages, deals won and lost.
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'deal.moved', 'at', e.occurred_at, 'source_kind', 'deal_event',
          'source_id', e.id, 'subject_id', d.id, 'did', e.actor_id = _account,
          'on_record', _account = any (public.reward_deal_people(d.id)),
          'from_id', e.payload ->> 'from_stage_id', 'to_id', e.payload ->> 'to_stage_id',
          'value', coalesce(d.value, 0), 'currency', d.currency,
          'note', case when _pipeline then d.title end) as x
      from public.deal_events e
      join public.deals d on d.id = e.deal_id
      where e.user_id = _space and e.kind = 'stage' and e.occurred_at >= _since and not d.is_demo
        and (e.actor_id = _account or _account = any (public.reward_deal_people(d.id)))
      order by e.occurred_at
      limit 1000
    ) q
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object(
          'event', case when d.won_at is not null then 'deal.won' else 'deal.lost' end,
          'at', coalesce(d.won_at, d.lost_at), 'source_kind', 'deal', 'source_id', d.id, 'subject_id', d.id,
          'did', coalesce((
            select e.actor_id = _account from public.deal_events e
            where e.deal_id = d.id and e.kind = 'stage'
              and coalesce((e.payload ->> case when d.won_at is not null then 'won' else 'lost' end)::boolean, false)
            order by e.occurred_at desc limit 1), d.created_by = _account),
          'on_record', _account = any (public.reward_deal_people(d.id)),
          'value', coalesce(d.value, 0), 'currency', d.currency,
          'note', case when _pipeline then d.title end) as x
      from public.deals d
      where d.user_id = _space and not d.is_demo
        and coalesce(d.won_at, d.lost_at) >= _since
      order by coalesce(d.won_at, d.lost_at)
      limit 1000
    ) q
    where (x ->> 'did')::boolean or (x ->> 'on_record')::boolean
  ), '[]'::jsonb);

  -- Tasks: sales tasks (the person it is for, whoever ticked it off), tasks of milestones.
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'task.done', 'at', t.completed_at, 'source_kind', 'crm_task',
      'source_id', t.id, 'subject_id', t.id, 'did', t.completed_by = _account,
      'on_record', t.assignee_id = _account, 'task_kind', 'crm_task',
      'on_time', date_trunc('minute', t.completed_at) <= date_trunc('minute', t.due_at),
      'priced', t.reward_amount is not null, 'price', t.reward_amount, 'price_currency', t.reward_currency,
      'note', t.title))
    from (select * from public.crm_tasks t
          where t.user_id = _space and t.status = 'done' and t.completed_at >= _since and not t.is_demo
            and (t.assignee_id = _account or t.completed_by = _account)
          order by t.completed_at limit 1000) t
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'task.done', 'at', t.completed_at, 'source_kind', 'task',
      'source_id', t.id, 'subject_id', t.id, 'did', true, 'on_record', true, 'task_kind', 'task',
      'on_time', t.due_date is null or (t.completed_at at time zone _zone)::date <= t.due_date,
      'priced', t.reward_amount is not null, 'price', t.reward_amount, 'price_currency', t.reward_currency,
      'note', t.title))
    from (select * from public.tasks t
          where t.user_id = _space and t.status = 'done' and t.completed_by = _account
            and t.completed_at >= _since and not t.is_demo
          order by t.completed_at limit 1000) t
  ), '[]'::jsonb);

  -- Invoices of the worker's deals (who issued one is not kept).
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'invoice.issued', 'at', (i.issued_on + time '12:00') at time zone _zone,
          'source_kind', 'invoice', 'source_id', i.id, 'subject_id', i.id, 'did', false, 'on_record', true,
          'value', i.subtotal, 'currency', i.currency, 'note', case when _finance then i.number end) as x
      from public.invoices i
      where i.user_id = _space and i.kind = 'invoice' and i.cancelled_at is null and i.deal_id is not null
        and i.issued_on >= (_since at time zone _zone)::date
        and _account = any (public.reward_deal_people(i.deal_id))
      union all
      select jsonb_build_object('event', 'invoice.paid', 'at', (i.paid_on + time '12:00') at time zone _zone,
          'source_kind', 'invoice', 'source_id', i.id, 'subject_id', i.id, 'did', false, 'on_record', true,
          'value', i.subtotal, 'currency', i.currency, 'note', case when _finance then i.number end)
      from public.invoices i
      where i.user_id = _space and i.kind = 'invoice' and i.cancelled_at is null and i.deal_id is not null
        and i.paid_on >= (_since at time zone _zone)::date
        and _account = any (public.reward_deal_people(i.deal_id))
      limit 1000
    ) q
  ), '[]'::jsonb);
  return _out;
end;
$$;

create or replace function public.reward_run_monthly()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _rule record;
  _zone text;
  _month date;
  _start timestamptz;
  _end timestamptz;
  _count integer := 0;
  _entry record;
  _plan public.reward_plans;
  _row record;
  _n integer;
  _running numeric;
  _amount numeric;
  _cap numeric;
begin
  -- Each active "every month" rule has a planned entry for the current month of its space.
  for _rule in
    select r.*, p.currency as plan_currency, p.space_id as plan_space, p.active_from, p.active_to
    from public.reward_plan_rules r
    join public.reward_plans p on p.id = r.plan_id
    join public.workers w on w.id = r.worker_id and w.status = 'active'
    where r.kind = 'event' and r.active and r.definition -> 'event' ->> 'key' = 'time.month'
  loop
    _zone := public.reward_zone(_rule.plan_space);
    _month := date_trunc('month', now() at time zone _zone)::date;
    continue when _rule.active_from is not null and _rule.active_from > (_month + interval '1 month - 1 day')::date;
    continue when _rule.active_to is not null and _rule.active_to < _month;
    _end := ((_month + interval '1 month')::timestamp at time zone _zone) - interval '1 second';
    perform public.reward_reconcile(
      _rule.plan_space, 'month',
      md5(_rule.id::text || ':' || to_char(_month, 'YYYY-MM'))::uuid,
      array[row(_rule.worker_id, 'event', _rule.id, (_rule.definition -> 'reward' ->> 'amount')::numeric,
                _rule.plan_currency, 'planned', _end, null, null, null, false)::public.reward_wish],
      'add');
  end loop;

  -- Months that ended: earned.
  for _entry in
    select e.id, e.worker_id, e.occurred_at from public.reward_entries e
    where e.source_kind = 'month' and e.status = 'planned' and e.occurred_at < now()
  loop
    _plan := public.reward_plan_for(_entry.worker_id, _entry.occurred_at);
    if _plan.id is null then
      delete from public.reward_entries where id = _entry.id;
    else
      update public.reward_entries
      set status = public.reward_status_for(_plan),
          approved_at = case when _plan.approval = 'auto' then now() end
      where id = _entry.id;
      _count := _count + 1;
    end if;
  end loop;

  -- Meetings that happened in the last week (a booking confirmed and not a no-show, a meeting in the calendar).
  for _row in
    select b.id, b.space_id, b.host_user_id, b.ends_at, b.contact_id, b.guest_company
    from public.bookings b
    where b.status = 'confirmed' and b.no_show_at is null and b.host_user_id is not null
      and b.ends_at < now() and b.ends_at >= now() - interval '7 days'
      and exists (
        select 1 from public.reward_plan_rules r join public.workers w on w.id = r.worker_id
        where r.space_id = b.space_id and w.user_id = b.host_user_id and r.kind = 'event' and r.active
          and r.definition -> 'event' ->> 'key' = 'meeting.held')
    limit 2000
  loop
    perform public.reward_fire(public.reward_worker_of(_row.space_id, _row.host_user_id),
      (case when _row.contact_id is not null then public.reward_contact_facts(_row.contact_id) else '{}'::jsonb end)
      || jsonb_build_object('event', 'meeting.held', 'via', 'scheduler', 'did', true, 'on_record', true,
           'subject_id', _row.id, 'note', _row.guest_company),
      'booking', _row.id, _row.ends_at, 'add');
  end loop;
  for _row in
    select e.id, e.user_id, e.actor_id, coalesce(e.ends_at, e.starts_at + interval '1 hour') as ended,
           e.contact_id, case when e.private then null else e.title end as title
    from public.calendar_events e
    where e.kind = 'meeting' and e.source in ('manual', 'contact_move') and not e.is_demo and not e.all_day
      and e.actor_id is not null
      and coalesce(e.ends_at, e.starts_at + interval '1 hour') < now()
      and coalesce(e.ends_at, e.starts_at + interval '1 hour') >= now() - interval '7 days'
      and exists (
        select 1 from public.reward_plan_rules r join public.workers w on w.id = r.worker_id
        where r.space_id = e.user_id and w.user_id = e.actor_id and r.kind = 'event' and r.active
          and r.definition -> 'event' ->> 'key' = 'meeting.held')
    limit 2000
  loop
    perform public.reward_fire(public.reward_worker_of(_row.user_id, _row.actor_id),
      (case when _row.contact_id is not null then public.reward_contact_facts(_row.contact_id) else '{}'::jsonb end)
      || jsonb_build_object('event', 'meeting.held', 'via', 'calendar', 'did', true, 'on_record', true,
           'subject_id', _row.id, 'note', _row.title),
      'calendar_event', _row.id, _row.ended, 'add');
  end loop;

  -- Last month, once it ended: tiers recounted in order (unpaid rewards only,
  -- under the cap) and the bonus made or taken back. Run daily: nothing doubles.
  for _rule in
    select r.* from public.reward_plan_rules r
    where r.kind = 'event'
      and (r.definition -> 'reward' ->> 'type' = 'tiers' or r.definition -> 'limits' ? 'bonus')
  loop
    _zone := public.reward_zone(_rule.space_id);
    _month := (date_trunc('month', now() at time zone _zone) - interval '1 month')::date;
    _start := _month::timestamp at time zone _zone;
    _end := (_month + interval '1 month')::timestamp at time zone _zone;
    if _rule.definition -> 'reward' ->> 'type' = 'tiers' then
      _n := 0;
      _running := 0;
      _cap := (_rule.definition -> 'limits' ->> 'cap')::numeric;
      for _entry in
        select e.id, e.amount, e.status from public.reward_entries e
        where e.rule_id = _rule.id and e.source_kind <> 'bonus' and e.corrects_id is null
          and e.reversed_at is null and e.amount > 0 and e.status in ('pending', 'approved', 'paid')
          and e.occurred_at >= _start and e.occurred_at < _end
        order by e.occurred_at, e.created_at
      loop
        _n := _n + 1;
        if _entry.status = 'paid' then
          _running := _running + _entry.amount;
          continue;
        end if;
        select (t ->> 'amount')::numeric into _amount
        from jsonb_array_elements(_rule.definition -> 'reward' -> 'tiers') t
        where (t ->> 'from')::integer <= _n
        order by (t ->> 'from')::integer desc limit 1;
        if _cap is not null then
          _amount := greatest(least(_amount, _cap - _running), 0);
        end if;
        if _amount <= 0 then
          delete from public.reward_entries where id = _entry.id;
          _n := _n - 1;
          continue;
        end if;
        if _amount <> _entry.amount then
          update public.reward_entries set amount = _amount where id = _entry.id;
        end if;
        _running := _running + _amount;
      end loop;
    end if;
    perform public.reward_bonus_sync(_rule.id, _end - interval '1 second');
  end loop;
  return _count;
end;
$$;

create or replace function public.reward_on_calendar_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _worker uuid;
begin
  if tg_op = 'DELETE' then
    if old.kind = 'meeting' then
      perform public.reward_undo_source('calendar_event', old.id, false);
    end if;
    return null;
  end if;
  if new.kind <> 'meeting' or new.source <> 'manual' or new.is_demo or new.actor_id is null then
    return null;
  end if;
  _worker := public.reward_worker_of(new.user_id, new.actor_id);
  if _worker is null then
    return null;
  end if;
  perform public.reward_fire(
    _worker,
    (case when new.contact_id is not null then public.reward_contact_facts(new.contact_id) else '{}'::jsonb end)
    || jsonb_build_object('event', 'meeting.booked', 'via', 'calendar', 'did', true, 'on_record', true,
         'subject_id', coalesce(new.contact_id, new.id), 'note', case when new.private then null else new.title end),
    'calendar_event', new.id, new.created_at, 'add');
  return null;
end;
$$;

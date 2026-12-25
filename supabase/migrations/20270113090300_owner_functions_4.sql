-- 37.3 (4/4): the owner check of the company, workers, rewards and chat
-- through is_space_owner() / owned_spaces() (path B of docs/vic-firem.md,
-- step 3). Same signature, return type, security and search path.

-- company_can_edit_worker
CREATE OR REPLACE FUNCTION public.company_can_edit_worker(_worker_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null
    and (
      exists (select 1 from public.workers w where w.id = _worker_id and public.is_space_owner(w.owner_id))
      or exists (
        select 1 from public.workers w
        where w.id = _worker_id
          and not public.is_space_owner(w.owner_id)
          and w.user_id is distinct from auth.uid()
          and public.has_permission(w.owner_id, 'company', 'update')
          and w.id in (select v.id from public.company_visible_worker_ids_in(w.owner_id) v (id))
      )
    ),
    false
  );
$function$;

-- company_groups
CREATE OR REPLACE FUNCTION public.company_groups()
 RETURNS TABLE(id uuid, name text, color text, description text, "position" integer, member_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with visible as (
    select v.id from public.company_visible_worker_ids() v (id)
  )
  select
    g.id,
    g.name,
    g.color,
    g.description,
    g.position,
    (select count(*) from public.worker_group_members m
     where m.group_id = g.id and m.worker_id in (select visible.id from visible))::integer
  from public.worker_groups g
  where g.owner_id = public.current_workspace_id()
    and (
      public.is_space_owner(g.owner_id)
      or exists (
        select 1 from public.worker_group_members m
        where m.group_id = g.id and m.worker_id in (select visible.id from visible)
      )
    )
  order by g.position, g.name
  limit 200;
$function$;

-- company_mcp_clients
CREATE OR REPLACE FUNCTION public.company_mcp_clients()
 RETURNS TABLE(worker_id uuid, clients integer, last_used_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select w.id, count(g.id)::integer, max(g.last_used_at)
  from public.workers w
  join public.mcp_grants g
    on g.user_id = w.user_id
   and w.owner_id = any (g.space_ids)
   and g.revoked_at is null
  where w.owner_id = any ((select public.owned_spaces())::uuid[])
  group by w.id;
$function$;

-- company_remove_worker
CREATE OR REPLACE FUNCTION public.company_remove_worker(_worker_id uuid, _assignee uuid DEFAULT NULL::uuid)
 RETURNS TABLE(deals integer, crm_tasks integer, worker_tasks integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _worker public.workers;
  _read_only boolean;
  _target_worker uuid;
  _deals integer := 0;
  _tasks integer := 0;
  _worker_tasks integer := 0;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  select * into _worker from public.workers w
  where w.id = _worker_id and public.is_space_owner(w.owner_id)
  for update;
  if not found then
    raise exception 'worker_not_found' using errcode = 'no_data_found';
  end if;
  if _worker.status = 'inactive' then
    return query select 0, 0, 0;
    return;
  end if;
  _read_only := public.workspace_read_only(_worker.owner_id);

  if _assignee is not null then
    if _read_only then
      raise exception 'read_only' using errcode = 'P0001', hint = 'The trial has ended.';
    end if;
    if _assignee is not distinct from _worker.user_id
       or not public.is_workspace_member(_worker.owner_id, _assignee) then
      raise exception 'worker_assignee_outside' using errcode = 'check_violation';
    end if;
    if _worker.user_id is not null then
      insert into public.deal_assignees (user_id, deal_id, assignee_id, created_by)
      select d.user_id, d.id, _assignee, _uid
      from public.deal_assignees a
      join public.deals d on d.id = a.deal_id
      join public.pipeline_stages s on s.id = d.stage_id
      where a.assignee_id = _worker.user_id
        and d.user_id = _worker.owner_id
        and not s.is_won and not s.is_lost
        and not exists (
          select 1 from public.deal_assignees o
          where o.deal_id = d.id and o.assignee_id <> _worker.user_id
        )
      on conflict do nothing;
      delete from public.deal_assignees a
      using public.deals d, public.pipeline_stages s
      where a.deal_id = d.id
        and s.id = d.stage_id
        and a.assignee_id = _worker.user_id
        and d.user_id = _worker.owner_id
        and not s.is_won and not s.is_lost;
      get diagnostics _deals = row_count;
      update public.crm_tasks c
      set assignee_id = _assignee
      where c.user_id = _worker.owner_id and c.assignee_id = _worker.user_id and c.status = 'open';
      get diagnostics _tasks = row_count;
    end if;
    select w.id into _target_worker from public.workers w
    where w.owner_id = _worker.owner_id and w.user_id = _assignee and w.status = 'active' and w.id <> _worker.id;
    if _target_worker is not null then
      update public.worker_tasks t
      set worker_id = _target_worker
      where t.worker_id = _worker.id and t.owner_id = _worker.owner_id and t.status <> 'done';
      get diagnostics _worker_tasks = row_count;
    end if;
  end if;

  if not _read_only then
    update public.workers w set manager_id = _worker.manager_id
    where w.owner_id = _worker.owner_id and w.manager_id = _worker.id;
  end if;
  delete from public.worker_invites i where i.worker_id = _worker.id and i.accepted_at is null;
  update public.workers w set status = 'inactive' where w.id = _worker.id;
  return query select _deals, _tasks, _worker_tasks;
end;
$function$;

-- company_visible_worker_ids_in
CREATE OR REPLACE FUNCTION public.company_visible_worker_ids_in(_space uuid)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _me uuid;
begin
  if _uid is null or _space is null then
    return;
  end if;
  if public.is_space_owner(_space) then
    return query select w.id from public.workers w where w.owner_id = _space;
    return;
  end if;
  select m.worker_id into _me from public.memberships m
  join public.workers w on w.id = m.worker_id and w.status = 'active'
  where m.user_id = _uid and m.space_id = _space and m.role = 'worker' and m.status = 'active';
  if _me is null or not public.has_permission(_space, 'company', 'view') then
    return;
  end if;
  if public.has_permission(_space, 'company', 'view_all') then
    return query select w.id from public.workers w where w.owner_id = _space;
    return;
  end if;
  return query
    with recursive branch (id) as (
      select _me
      union
      select w.id from public.workers w
      join branch b on w.manager_id = b.id
      where w.owner_id = _space
    )
    select branch.id from branch;
end;
$function$;

-- company_worker_impact
CREATE OR REPLACE FUNCTION public.company_worker_impact(_worker_id uuid)
 RETURNS TABLE(open_deals integer, open_crm_tasks integer, open_worker_tasks integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    case when w.user_id is null then 0 else (
      select count(*) from public.deal_assignees a
      join public.deals d on d.id = a.deal_id
      join public.pipeline_stages s on s.id = d.stage_id
      where a.assignee_id = w.user_id and d.user_id = w.owner_id
        and not s.is_won and not s.is_lost
    ) end::integer,
    case when w.user_id is null then 0 else (
      select count(*) from public.crm_tasks c
      where c.user_id = w.owner_id and c.assignee_id = w.user_id and c.status = 'open'
    ) end::integer,
    (select count(*) from public.worker_tasks t
     where t.worker_id = w.id and t.owner_id = w.owner_id and t.status <> 'done')::integer
  from public.workers w
  where w.id = _worker_id and public.is_space_owner(w.owner_id);
$function$;

-- record_worker_payment
CREATE OR REPLACE FUNCTION public.record_worker_payment(_worker_id uuid, _amount numeric, _paid_at timestamp with time zone, _note text)
 RETURNS worker_payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _owner uuid := (select w.owner_id from public.workers w where w.id = _worker_id and public.is_space_owner(w.owner_id));
  _currency text;
  _payment public.worker_payments;
  _credit numeric;
  _earning record;
begin
  if _owner is null then
    raise exception 'worker_not_found' using errcode = 'no_data_found';
  end if;
  if _amount is null or _amount <= 0 or _amount > 100000000 then
    raise exception 'amount_invalid' using errcode = 'check_violation';
  end if;
  if _note is not null and char_length(_note) > 200 then
    raise exception 'note_too_long' using errcode = 'check_violation';
  end if;

  select currency into _currency from public.user_settings where user_id = _owner;

  insert into public.worker_payments (owner_id, worker_id, amount, currency, paid_at, note)
  values (_owner, _worker_id, round(_amount, 2), coalesce(_currency, 'CZK'),
          least(coalesce(_paid_at, now()), now()), nullif(trim(_note), ''))
  returning * into _payment;

  -- Everything paid so far minus what is already marked paid covers approved earnings in order.
  _credit :=
    coalesce((select sum(amount) from public.worker_payments where worker_id = _worker_id), 0)
    - coalesce((select sum(amount) from public.worker_earnings
                where worker_id = _worker_id and status = 'paid'), 0);

  for _earning in
    select id, amount from public.worker_earnings
    where worker_id = _worker_id and status = 'approved'
    order by approved_at, created_at, amount, id
  loop
    -- One that does not fit waits for the next payment; smaller later ones may still fit.
    continue when _earning.amount > _credit;
    update public.worker_earnings
    set status = 'paid', paid_at = _payment.paid_at, payment_id = _payment.id
    where id = _earning.id;
    _credit := _credit - _earning.amount;
  end loop;

  return _payment;
end;
$function$;

-- replace_reward_rules
CREATE OR REPLACE FUNCTION public.replace_reward_rules(_rules jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  -- The company the owner works in, else their own.
  _space uuid := case when public.is_space_owner(public.current_workspace_id()) then public.current_workspace_id()
                  else (public.owned_spaces())[1] end;
  _count integer;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(_rules) <> 'array' or jsonb_array_length(_rules) > 100 then
    raise exception 'invalid_rules' using errcode = 'check_violation';
  end if;

  update public.reward_rules set is_active = false where owner_id = _space and is_active;

  insert into public.reward_rules (owner_id, worker_id, name, rules, is_active)
  select _space, nullif(item ->> 'workerId', '')::uuid, item ->> 'name', item -> 'rule', true
  from jsonb_array_elements(_rules) as item;
  get diagnostics _count = row_count;
  return _count;
end;
$function$;

-- reward_can_manage
CREATE OR REPLACE FUNCTION public.reward_can_manage(_space uuid, _worker uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null
    and (
      (_worker = _space and public.is_space_owner(_space))
      or (
        exists (select 1 from public.workers w where w.id = _worker and w.owner_id = _space)
        and (
          public.is_space_owner(_space)
          or (
            public.has_permission(_space, 'company', 'rewards')
            and not exists (
              select 1 from public.workers w where w.id = _worker and w.user_id = auth.uid()
            )
            and _worker in (select v.id from public.company_visible_worker_ids_in(_space) v (id))
          )
        )
      )
    ),
    false
  );
$function$;

-- reward_history
CREATE OR REPLACE FUNCTION public.reward_history(_worker uuid, _days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  select p.space_id, p.account_id into _space, _account from public.reward_person(_worker) p;
  if _space is null or not public.reward_can_manage(_space, _worker) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;
  _since := now() - make_interval(days => least(greatest(coalesce(_days, 30), 1), 90));
  _zone := public.reward_zone(_space);
  _owner := public.is_space_owner(_space);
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
          where t.user_id = _space and t.status = 'done'
            and coalesce(t.assignee_id, t.completed_by) = _account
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
$function$;

-- reward_manager_in
CREATE OR REPLACE FUNCTION public.reward_manager_in(_space uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    auth.uid() is not null and _space is not null
    and (public.is_space_owner(_space) or public.has_permission(_space, 'company', 'rewards')),
    false
  );
$function$;

-- reward_set_price
CREATE OR REPLACE FUNCTION public.reward_set_price(_source_kind text, _source_id uuid, _amount numeric, _currency text, _worker_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _space uuid;
  _recipient uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if _amount is not null and (_amount <= 0 or _amount > 10000000) then
    raise exception 'amount_invalid' using errcode = 'check_violation';
  end if;
  if _amount is not null and (_currency is null or _currency !~ '^[A-Z]{3}$') then
    raise exception 'currency_invalid' using errcode = 'check_violation';
  end if;

  if _source_kind = 'crm_task' then
    select t.user_id, public.reward_worker_of(t.user_id, t.assignee_id) into _space, _recipient
    from public.crm_tasks t where t.id = _source_id;
  elsif _source_kind = 'worker_task' then
    select t.owner_id, t.worker_id into _space, _recipient
    from public.worker_tasks t where t.id = _source_id;
  elsif _source_kind = 'task' then
    -- Whoever ticks a milestone task off is paid: only the owner prices them.
    select t.user_id into _space from public.tasks t where t.id = _source_id and public.is_space_owner(t.user_id);
  elsif _source_kind = 'deal' then
    select d.user_id into _space from public.deals d where d.id = _source_id;
    -- Whoever is on the deal (or made it) is paid by it: never their own price.
    if _space is not null and not public.is_space_owner(_space) and exists (
      select 1 from public.deals d where d.id = _source_id and d.created_by = auth.uid()
      union all
      select 1 from public.deal_assignees a where a.deal_id = _source_id and a.assignee_id = auth.uid()
    ) then
      raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
    end if;
  elsif _source_kind = 'milestone' then
    select m.user_id into _space from public.milestones m where m.id = _source_id;
    _recipient := _worker_id;
    if _worker_id is not null and not exists (
      select 1 from public.workers w where w.id = _worker_id and w.owner_id = _space
    ) then
      raise exception 'worker_not_found' using errcode = 'no_data_found';
    end if;
  else
    raise exception 'source_invalid' using errcode = 'check_violation';
  end if;
  if _space is null or not public.reward_manager_in(_space) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;
  -- Nobody but the owner prices their own work.
  if _recipient is not null and not public.is_space_owner(_space) and not public.reward_can_manage(_space, _recipient) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;

  if _source_kind = 'crm_task' then
    update public.crm_tasks set reward_amount = _amount, reward_currency = case when _amount is null then null else _currency end
    where id = _source_id;
  elsif _source_kind = 'worker_task' then
    update public.worker_tasks set reward_amount = _amount, reward_currency = case when _amount is null then null else _currency end
    where id = _source_id;
  elsif _source_kind = 'task' then
    update public.tasks set reward_amount = _amount, reward_currency = case when _amount is null then null else _currency end
    where id = _source_id;
  elsif _source_kind = 'deal' then
    update public.deals set reward_amount = _amount, reward_currency = case when _amount is null then null else _currency end
    where id = _source_id;
  else
    update public.milestones
    set reward_amount = _amount,
        reward_currency = case when _amount is null then null else _currency end,
        reward_worker_id = _worker_id
    where id = _source_id;
  end if;
end;
$function$;

-- section_access_approve
CREATE OR REPLACE FUNCTION public.section_access_approve(_worker uuid, _section text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _account uuid;
  _space uuid;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select w.user_id, w.owner_id into _account, _space from public.workers w
  where w.id = _worker and public.is_space_owner(w.owner_id);
  if not found
     or _section not in (
       'milestones', 'contacts', 'pipeline', 'tasks', 'cold_calling', 'calendar',
       'scheduler', 'finance', 'invoices', 'company'
     ) then
    raise exception 'access_request_target' using errcode = 'P0001';
  end if;

  insert into public.worker_permission_grants (owner_id, worker_id, section, action, allowed)
  select _space, _worker, c.section, c.action, true
  from public.permission_catalog() c
  where c.section = _section
  on conflict (worker_id, section, action) do update set allowed = true, updated_at = now();

  update public.worker_data_scopes s
  set
    contact_tables = case when _section in ('contacts', 'cold_calling') then null else s.contact_tables end,
    move_tables = case when _section in ('contacts', 'cold_calling') then null else s.move_tables end,
    contacts_own = case when _section in ('contacts', 'cold_calling') then false else s.contacts_own end,
    pipeline_stages = case when _section = 'pipeline' then null else s.pipeline_stages end
  where s.worker_id = _worker;

  update public.account_notifications n
  set read_at = coalesce(n.read_at, now())
  where n.user_id = _space and n.kind = 'access_requested'
    and n.worker_id = _worker and n.section = _section;

  if _account is not null then
    insert into public.account_notifications (user_id, kind, space_id, actor_id, section)
    values (_account, 'access_granted', _space, _uid, _section);
  end if;
  return true;
end;
$function$;

-- settle_idle_work_sessions
CREATE OR REPLACE FUNCTION public.settle_idle_work_sessions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _session public.work_sessions;
  _effective timestamptz;
  _closed integer := 0;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  for _session in
    select s.* from public.work_sessions s
    join public.workers w on w.id = s.worker_id
    where s.ended_at is null and (w.owner_id = any ((select public.owned_spaces())::uuid[]) or w.user_id = _uid)
  loop
    _effective := public.work_session_effective_end(_session);
    if _effective < now() then
      update public.work_sessions set ended_at = _effective, end_reason = 'idle'
      where id = _session.id;
      _closed := _closed + 1;
    end if;
  end loop;
  return _closed;
end;
$function$;

-- work_seconds_for_day
CREATE OR REPLACE FUNCTION public.work_seconds_for_day(_worker_id uuid, _day date, _timezone text)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with bounds as (
    select
      (_day::timestamp at time zone _timezone) as day_start,
      ((_day + 1)::timestamp at time zone _timezone) as day_end
  )
  select coalesce(sum(
    extract(epoch from
      least(public.work_session_effective_end(s), b.day_end)
      - greatest(s.started_at, b.day_start)
    )
  ), 0)::integer
  from public.work_sessions s, bounds b
  where s.worker_id = _worker_id
    and (s.owner_id = any ((select public.owned_spaces())::uuid[]) or s.worker_id in (select public.my_worker_ids()))
    and s.started_at < b.day_end
    and public.work_session_effective_end(s) > b.day_start;
$function$;

-- worker_document_object_access
CREATE OR REPLACE FUNCTION public.worker_document_object_access(_name text, _write boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _owner text := split_part(_name, '/', 1);
  _worker text := split_part(_name, '/', 2);
  _row public.workers;
begin
  if _owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or _worker !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or split_part(_name, '/', 3) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or split_part(_name, '/', 4) <> '' then
    return false;
  end if;
  select * into _row from public.workers w where w.id = _worker::uuid and w.owner_id = _owner::uuid;
  if not found then
    return false;
  end if;
  if _write then
    return not public.workspace_read_only(_row.owner_id) and public.company_can_edit_worker(_row.id);
  end if;
  return public.is_space_owner(_row.owner_id)
    or public.worker_documents_own(_row.id)
    or public.company_can_edit_worker(_row.id);
end;
$function$;

-- worker_invite_respond_code
CREATE OR REPLACE FUNCTION public.worker_invite_respond_code(_code text, _accept boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _uid uuid := auth.uid();
  _email text;
  _row public.worker_invites;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  select lower(btrim(u.email)) into _email from auth.users u where u.id = _uid;
  select * into _row from public.worker_invites i where i.code = btrim(coalesce(_code, '')) for update;
  if not found or _row.accepted_at is not null or _row.declined_at is not null
     or _row.replaced_at is not null or _row.expires_at <= now() then
    raise exception 'invite_invalid' using errcode = 'check_violation';
  end if;
  if public.is_space_owner(_row.owner_id) then
    raise exception 'invite_self' using errcode = 'check_violation';
  end if;
  if _row.invitee_id is not null and _row.invitee_id <> _uid then
    raise exception 'invite_other_account' using errcode = 'check_violation';
  end if;
  if _row.invitee_id is null and _row.email is not null
     and lower(btrim(_row.email)) is distinct from _email then
    raise exception 'invite_other_account' using errcode = 'check_violation';
  end if;
  if not coalesce(_accept, false) and _row.invitee_id is null and _row.email is null then
    raise exception 'invite_other_account' using errcode = 'check_violation';
  end if;
  if _row.invitee_id is null then
    update public.worker_invites set invitee_id = _uid, updated_at = now() where id = _row.id;
  end if;
  return public.worker_invite_respond(_row.id, coalesce(_accept, false));
end;
$function$;

-- worker_month_stats
CREATE OR REPLACE FUNCTION public.worker_month_stats(_month_start date, _timezone text)
 RETURNS TABLE(worker_id uuid, work_seconds integer, earned numeric, pending_amount numeric, pending_count integer, tasks_total integer, tasks_done integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with bounds as (
    select
      (_month_start::timestamp at time zone _timezone) as from_at,
      ((_month_start + interval '1 month')::timestamp at time zone _timezone) as to_at,
      _month_start as from_day,
      (_month_start + interval '1 month')::date as to_day
  ),
  mine as (
    select w.id from public.workers w
    where w.owner_id = any ((select public.owned_spaces())::uuid[]) or w.user_id = (select auth.uid())
  )
  select
    m.id,
    public.work_seconds_between(m.id, b.from_at, b.to_at),
    coalesce((select sum(e.amount) from public.worker_earnings e
              where e.worker_id = m.id and e.status in ('approved', 'paid')
                and e.created_at >= b.from_at and e.created_at < b.to_at), 0),
    coalesce((select sum(e.amount) from public.worker_earnings e
              where e.worker_id = m.id and e.status = 'pending'), 0),
    (select count(*)::integer from public.worker_earnings e
     where e.worker_id = m.id and e.status = 'pending'),
    (select count(*)::integer from public.worker_tasks t
     where t.worker_id = m.id and (
       (t.due_date >= b.from_day and t.due_date < b.to_day)
       or (t.completed_at >= b.from_at and t.completed_at < b.to_at)
       or (t.due_date is null and t.created_at >= b.from_at and t.created_at < b.to_at))),
    (select count(*)::integer from public.worker_tasks t
     where t.worker_id = m.id and t.status = 'done' and (
       (t.due_date >= b.from_day and t.due_date < b.to_day)
       or (t.completed_at >= b.from_at and t.completed_at < b.to_at)
       or (t.due_date is null and t.created_at >= b.from_at and t.created_at < b.to_at)))
  from mine m, bounds b;
$function$;

-- worker_tasks_guard
CREATE OR REPLACE FUNCTION public.worker_tasks_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if public.is_client_request()
     and public.is_space_owner(old.owner_id) is not true
     and (to_jsonb(new) - array['status', 'completed_at', 'updated_at'])
         <> (to_jsonb(old) - array['status', 'completed_at', 'updated_at']) then
    raise exception 'worker_may_only_change_status' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$;

-- chat_messages_guard
CREATE OR REPLACE FUNCTION public.chat_messages_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  _channel public.chat_channels;
  _me uuid;
  _mine boolean;
  _fresh boolean;
begin
  if tg_op = 'INSERT' then
    select * into _channel from public.chat_channels c where c.id = new.channel_id;
    if not found then
      raise exception 'chat_channel_not_found' using errcode = 'no_data_found';
    end if;
    if _channel.archived_at is not null then
      raise exception 'chat_channel_archived' using errcode = 'check_violation';
    end if;
    new.owner_id := _channel.owner_id;
    if public.is_client_request() then
      _me := public.chat_member_token(_channel.owner_id);
      if _me is null or not exists (
        select 1 from public.chat_members m where m.channel_id = _channel.id and m.member = _me
      ) then
        raise exception 'chat_not_member' using errcode = 'insufficient_privilege';
      end if;
      new.sender_user_id := auth.uid();
      new.sender_is_owner := _me = _channel.owner_id;
      new.sender_worker_id := case when _me = _channel.owner_id then null else _me end;
      new.created_at := now();
      new.edited_at := null;
      new.deleted_at := null;
      -- A removed worker reads nothing any more, so nobody writes to them.
      if _channel.kind = 'direct' and public.chat_direct_peer_gone(_channel.id) then
        raise exception 'chat_member_invalid' using errcode = 'check_violation';
      end if;
    end if;
    if new.deleted_at is null
       and char_length(btrim(new.body)) = 0 and jsonb_array_length(new.attachments) = 0 then
      raise exception 'chat_message_empty' using errcode = 'check_violation';
    end if;
    if not public.chat_attachments_valid(new.attachments, new.owner_id, new.id) then
      raise exception 'chat_attachments_invalid' using errcode = 'check_violation';
    end if;
    if new.reply_to_id is not null and not exists (
      select 1 from public.chat_messages r
      where r.id = new.reply_to_id and r.channel_id = new.channel_id
    ) then
      raise exception 'chat_reply_outside' using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if not public.is_client_request() then
    return new;
  end if;
  if old.deleted_at is not null then
    raise exception 'chat_message_deleted' using errcode = 'check_violation';
  end if;
  if (new.id, new.channel_id, new.owner_id, new.sender_user_id, new.sender_is_owner,
      new.sender_worker_id, new.created_at, new.reply_to_id)
     is distinct from
     (old.id, old.channel_id, old.owner_id, old.sender_user_id, old.sender_is_owner,
      old.sender_worker_id, old.created_at, old.reply_to_id)
  then
    raise exception 'chat_message_fixed' using errcode = 'check_violation';
  end if;
  _me := public.chat_member_token(old.owner_id);
  _mine := _me is not null and _me is not distinct from old.sender;
  _fresh := now() - old.created_at <= interval '15 minutes';

  if new.deleted_at is not null then
    if not ((_mine and _fresh) or public.is_space_owner(old.owner_id)) then
      raise exception 'chat_message_locked' using errcode = 'check_violation';
    end if;
    new.deleted_at := now();
    new.body := '';
    new.attachments := '[]'::jsonb;
    new.edited_at := old.edited_at;
    return new;
  end if;

  new.attachments := old.attachments;
  if new.body is distinct from old.body then
    if not (_mine and _fresh) then
      raise exception 'chat_message_locked' using errcode = 'check_violation';
    end if;
    if char_length(btrim(new.body)) = 0 and jsonb_array_length(old.attachments) = 0 then
      raise exception 'chat_message_empty' using errcode = 'check_violation';
    end if;
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$function$;

-- chat_set_muted_all
CREATE OR REPLACE FUNCTION public.chat_set_muted_all(_channel uuid, _muted boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.chat_channels c set muted_all = coalesce(_muted, false)
  where c.id = _channel and c.kind = 'group' and public.is_space_owner(c.owner_id);
  if not found then
    raise exception 'chat_owner_only' using errcode = 'insufficient_privilege';
  end if;
end;
$function$;

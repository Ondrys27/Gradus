-- =============================================================================
-- Messages, the owner's reward, feedback for the settled, a FAQ from the
-- guide's questions (step 32.3)
--
-- 1. "Typing…" in Messages: a private Realtime channel chat-typing:<channel>
--    per conversation, broadcast only, nothing stored. Only members of the
--    conversation hear it (chat_is_member); only members who show their
--    online status (presence_shown) and only in a conversation that is not
--    archived may send it.
--
-- 2. The owner's reward: the owner of a space is a person of the reward
--    engine too, named by the owner's own id (the same token as in the
--    chat: worker id, or the owner's user id). reward_plans, reward_entries
--    and reward_payouts get worker_ref (generated: null for the owner) and
--    their foreign key to workers moves onto it, so a worker's rows still go
--    with the worker and the owner's need no worker row. reward_person()
--    says whose a token is; the engine finds the owner's plan
--    (reward_plan_for), names the owner among the people of an event
--    (reward_candidates, reward_worker_of) only while the owner has a plan,
--    so without one nothing changes. Only the owner manages their own plan
--    (reward_can_manage), never a worker with "company: rewards". A payout
--    to the owner is booked in Finance as category ownerDraw ("Owner's
--    draw"), apart from the workers' rewards.
--
-- 3. Feedback only from settled accounts: profiles.feedback_last_at (the
--    last answer or close of any request for an opinion, written by the
--    client on its own row), app_settings.feedback_rules (the thresholds,
--    valid_feedback_rules(), admin_set_app_setting) and feedback_status():
--    the facts the app decides by, for the signed-in account.
--
-- 4. A FAQ from the questions to Grady's guide (30.8): guide_faq holds one
--    question of a section and language with its answer (text and steps),
--    how often it was asked, from the cache, the thumbs, the administrator's
--    corrected version and whether it is published in the help. No account,
--    no data of anyone's account (the question is cleaned before it is
--    kept). guide_questions gains the entry it belongs to, the thumb and a
--    random token to give it; guide_answers gains what the similarity match
--    needs (the normalised question, the scope of the answer, the rights it
--    was made for). Server only, like the rest of 30.8; the administration
--    changes entries through admin_guide_faq_save / _delete (owner or full
--    admin, aal2, audited).
--
-- Additive only: new tables, columns, functions and policies; three foreign
-- keys are replaced by the same keys on the generated column.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Typing in Messages
-- -----------------------------------------------------------------------------

create or replace function public.chat_typing_topic_allowed(_topic text, _send boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _channel uuid;
  _archived timestamptz;
begin
  if auth.uid() is null or _topic is null
    or _topic !~ '^chat-typing:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  _channel := substring(_topic from 13)::uuid;
  if not public.chat_is_member(_channel) then
    return false;
  end if;
  if not _send then
    return true;
  end if;
  select c.archived_at into _archived from public.chat_channels c where c.id = _channel;
  return _archived is null and public.presence_shown(auth.uid());
end;
$$;
revoke execute on function public.chat_typing_topic_allowed(text, boolean) from public, anon;
grant execute on function public.chat_typing_topic_allowed(text, boolean) to authenticated;

comment on function public.chat_typing_topic_allowed(text, boolean) is
  'The private channel chat-typing:<conversation> (32.3): members hear who is typing; only members who show their online status send it, never into an archived conversation.';

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists chat_typing_receive on realtime.messages';
    execute $p$
      create policy chat_typing_receive on realtime.messages for select to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and public.chat_typing_topic_allowed((select realtime.topic()), false)
      )
    $p$;
    execute 'drop policy if exists chat_typing_send on realtime.messages';
    execute $p$
      create policy chat_typing_send on realtime.messages for insert to authenticated
      with check (
        realtime.messages.extension = 'broadcast'
        and public.chat_typing_topic_allowed((select realtime.topic()), true)
      )
    $p$;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. The owner's reward
-- -----------------------------------------------------------------------------

-- The worker of a row, or null for the owner (the token equal to the space).
alter table public.reward_plans
  add column if not exists worker_ref uuid generated always as (nullif(worker_id, space_id)) stored;
alter table public.reward_entries
  add column if not exists worker_ref uuid generated always as (nullif(worker_id, space_id)) stored;
alter table public.reward_payouts
  add column if not exists worker_ref uuid generated always as (nullif(worker_id, space_id)) stored;

comment on column public.reward_plans.worker_id is
  'Whose plan: a worker of the space, or the space''s owner (worker_id = space_id, 32.3).';
comment on column public.reward_plans.worker_ref is
  'The worker of the plan, null for the owner (generated); the foreign key to workers is on it.';
comment on column public.reward_entries.worker_ref is
  'The worker of the entry, null for the owner (generated); the foreign key to workers is on it.';
comment on column public.reward_payouts.worker_ref is
  'The worker paid, null for the owner (generated); the foreign key to workers is on it.';

alter table public.reward_plans drop constraint if exists reward_plans_worker_fkey;
alter table public.reward_plans add constraint reward_plans_worker_fkey
  foreign key (worker_ref, space_id) references public.workers (id, owner_id) on delete cascade;
alter table public.reward_entries drop constraint if exists reward_entries_worker_fkey;
alter table public.reward_entries add constraint reward_entries_worker_fkey
  foreign key (worker_ref, space_id) references public.workers (id, owner_id) on delete cascade;
alter table public.reward_payouts drop constraint if exists reward_payouts_worker_fkey;
alter table public.reward_payouts add constraint reward_payouts_worker_fkey
  foreign key (worker_ref, space_id) references public.workers (id, owner_id) on delete cascade;

-- Whose a reward token is: a worker (their space, account and name) or the
-- owner of a space (the token is the owner's id). Nothing for anything else.
create or replace function public.reward_person(_worker uuid)
returns table (space_id uuid, account_id uuid, is_owner boolean, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select w.owner_id, w.user_id, false, w.name
  from public.workers w where w.id = _worker
  union all
  select p.id, p.id, true,
         coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.company_name), ''), '-')
  from public.profiles p
  where p.id = _worker and not exists (select 1 from public.workers w where w.id = _worker)
  limit 1;
$$;
revoke execute on function public.reward_person(uuid) from public, anon, authenticated;
grant execute on function public.reward_person(uuid) to service_role;

-- Whether the owner of a space has a reward plan (then the engine counts them in).
create or replace function public.reward_owner_has_plan(_space uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _space is not null and exists (
    select 1 from public.reward_plans p where p.worker_id = _space and p.space_id = _space
  );
$$;
revoke execute on function public.reward_owner_has_plan(uuid) from public, anon, authenticated;
grant execute on function public.reward_owner_has_plan(uuid) to service_role;

-- Whether the signed-in account manages the rewards of this person of this
-- space: the space's owner for everyone, themself included; a worker with
-- "company: rewards" for the workers they see in Company, never for themself
-- and never for the owner.
create or replace function public.reward_can_manage(_space uuid, _worker uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() is not null
    and (
      (_worker = _space and _space = auth.uid())
      or (
        exists (select 1 from public.workers w where w.id = _worker and w.owner_id = _space)
        and (
          _space = auth.uid()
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
$$;

-- The reward token of an account in a space: its active worker record, or
-- the owner themself while the owner has a plan.
create or replace function public.reward_worker_of(_space uuid, _account uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when _account is not null and _account = _space then
      case when public.reward_owner_has_plan(_space) then _space end
    else (
      select w.id from public.workers w
      where w.owner_id = _space and w.user_id = _account and w.status = 'active'
      limit 1
    )
  end;
$$;

-- The plan that holds on a day of the space: an active worker's, or the owner's.
create or replace function public.reward_plan_for(_worker uuid, _at timestamptz)
returns public.reward_plans
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.reward_plans p
  left join public.workers w on w.id = p.worker_id
  where p.worker_id = _worker
    and (w.status = 'active' or (w.id is null and p.worker_id = p.space_id))
    and (p.active_from is null
      or p.active_from <= (_at at time zone public.reward_zone(p.space_id))::date)
    and (p.active_to is null
      or p.active_to >= (_at at time zone public.reward_zone(p.space_id))::date)
  limit 1;
$$;

-- The people an event is about: who did it and who is on the record; the
-- owner among them while the owner has a plan.
create or replace function public.reward_candidates(_space uuid, _actor uuid, _record uuid[])
returns table (worker uuid, did boolean, on_record boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, coalesce(w.user_id = _actor, false), w.user_id = any (coalesce(_record, '{}'::uuid[]))
  from public.workers w
  where w.owner_id = _space and w.status = 'active' and w.user_id is not null
    and (w.user_id = _actor or w.user_id = any (coalesce(_record, '{}'::uuid[])))
  union all
  select _space, coalesce(_space = _actor, false), _space = any (coalesce(_record, '{}'::uuid[]))
  where (coalesce(_space = _actor, false) or _space = any (coalesce(_record, '{}'::uuid[])))
    and public.reward_owner_has_plan(_space);
$$;

-- One event of one person: the wishes of their plan, reconciled with the source.
create or replace function public.reward_fire(
  _worker uuid,
  _s jsonb,
  _source_kind text,
  _source_id uuid,
  _at timestamptz,
  _mode text default 'add'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _wishes public.reward_wish[];
  _space uuid;
begin
  if _worker is null then
    return;
  end if;
  _wishes := public.reward_wishes_for(_worker, _s, _at, null);
  if coalesce(array_length(_wishes, 1), 0) = 0 then
    return;
  end if;
  select p.space_id into _space from public.reward_person(_worker) p;
  perform public.reward_reconcile(_space, _source_kind, _source_id, _wishes, _mode);
end;
$$;

-- A manual reward: the owner may give one to themself too.
create or replace function public.reward_add_manual(
  _worker_id uuid,
  _amount numeric,
  _currency text,
  _occurred_on date,
  _note text,
  _source_kind text default null,
  _source_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _id uuid;
  _zone text;
begin
  select p.space_id into _space from public.reward_person(_worker_id) p;
  if _space is null or not public.reward_can_manage(_space, _worker_id) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;
  if _amount is null or _amount = 0 or abs(_amount) > 10000000 then
    raise exception 'amount_invalid' using errcode = 'check_violation';
  end if;
  if _currency is null or _currency !~ '^[A-Z]{3}$' then
    raise exception 'currency_invalid' using errcode = 'check_violation';
  end if;
  if _note is null or char_length(btrim(_note)) not between 1 and 300 then
    raise exception 'note_invalid' using errcode = 'check_violation';
  end if;
  if (_source_kind is null) <> (_source_id is null)
     or (_source_kind is not null and _source_kind not in ('crm_task', 'worker_task', 'task', 'deal', 'milestone')) then
    raise exception 'source_invalid' using errcode = 'check_violation';
  end if;
  _zone := public.reward_zone(_space);
  insert into public.reward_entries (
    space_id, worker_id, source_kind, source_id, rule_kind, amount, currency, status,
    occurred_at, approved_at, approved_by, note
  ) values (
    _space, _worker_id, coalesce(_source_kind, 'manual'), _source_id, 'manual', round(_amount, 2),
    _currency, 'approved',
    case when _occurred_on is null then now() else (_occurred_on + time '12:00') at time zone _zone end,
    now(), auth.uid(), btrim(_note)
  )
  returning id into _id;
  return _id;
end;
$$;

-- A payout: to the owner it is the owner's draw in Finance, apart from the workers' rewards.
create or replace function public.reward_payout_create(
  _worker_id uuid,
  _entry_ids uuid[],
  _paid_on date,
  _note text,
  _row_label text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _name text;
  _zone text;
  _today date;
  _currency text;
  _currency_max text;
  _total numeric;
  _count integer;
  _from date;
  _to date;
  _transaction uuid;
  _payout uuid;
  _paid_at timestamptz;
  _monday date;
  _month text;
  _label text := nullif(btrim(coalesce(_row_label, '')), '');
  _owner boolean;
begin
  select p.space_id, p.name, p.is_owner into _space, _name, _owner from public.reward_person(_worker_id) p;
  if _space is null or not public.reward_can_manage(_space, _worker_id) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(array_length(_entry_ids, 1), 0) = 0 or array_length(_entry_ids, 1) > 2000 then
    raise exception 'entries_invalid' using errcode = 'check_violation';
  end if;
  if _note is not null and char_length(_note) > 300 then
    raise exception 'note_invalid' using errcode = 'check_violation';
  end if;
  _zone := public.reward_zone(_space);
  _today := (now() at time zone _zone)::date;
  _paid_on := least(coalesce(_paid_on, _today), _today);

  -- Every entry asked for, approved, of this person; one currency.
  perform 1 from public.reward_entries where id = any (_entry_ids) for update;
  select count(*), min(currency), max(currency), sum(amount),
         min((occurred_at at time zone _zone)::date), max((occurred_at at time zone _zone)::date)
  into _count, _currency, _currency_max, _total, _from, _to
  from public.reward_entries
  where id = any (_entry_ids) and worker_id = _worker_id and status = 'approved';
  if _count <> (select count(distinct x) from unnest(_entry_ids) x) then
    raise exception 'entries_invalid' using errcode = 'check_violation';
  end if;
  if _currency is distinct from _currency_max then
    raise exception 'currency_mixed' using errcode = 'check_violation';
  end if;
  if _total is null or _total <= 0 then
    raise exception 'total_invalid' using errcode = 'check_violation';
  end if;

  insert into public.transactions (user_id, type, amount, currency, category, description, occurred_on)
  values (_space, 'expense', _total, _currency,
          case when _owner then 'ownerDraw' else 'rewards' end, left(_name, 200), _paid_on)
  returning id into _transaction;

  _paid_at := (_paid_on + time '12:00') at time zone _zone;
  insert into public.reward_payouts (
    space_id, worker_id, period_from, period_to, total, currency, paid_at, note, transaction_id, entries
  ) values (
    _space, _worker_id, _from, _to, _total, _currency, _paid_at, nullif(btrim(_note), ''),
    _transaction, _count
  )
  returning id into _payout;

  update public.reward_entries
  set status = 'paid', paid_at = _paid_at, payout_id = _payout
  where id = any (_entry_ids);

  -- The month plan of the week (its Monday's month), when there is an open one in this currency.
  _monday := _paid_on - (extract(isodow from _paid_on)::integer - 1);
  _month := to_char(_monday, 'YYYY-MM');
  if _label is not null and exists (
    select 1 from public.finance_plan_months m
    where m.user_id = _space and m.month = _month and m.currency = _currency and not m.closed
  ) and not exists (
    select 1 from public.finance_plan_rows r
    where r.user_id = _space and r.month = _month and r.kind = 'expense'
      and lower(btrim(r.label)) in (lower(left(_label, 120)), case when _owner then 'ownerdraw' else 'rewards' end)
  ) then
    insert into public.finance_plan_rows (user_id, month, kind, label, position, source)
    values (
      _space, _month, 'expense', left(_label, 120),
      coalesce((select max(r.position) + 1 from public.finance_plan_rows r
                where r.user_id = _space and r.month = _month and r.kind = 'expense'), 0),
      'manual'
    )
    on conflict do nothing;
  end if;
  return _payout;
end;
$$;

create or replace function public.reward_resync_planned(_worker uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _account uuid;
  _id uuid;
begin
  select p.space_id, p.account_id into _space, _account from public.reward_person(_worker) p;
  if _space is null then
    return;
  end if;
  for _id in
    select t.id from public.crm_tasks t
    where t.user_id = _space and t.assignee_id = _account and t.status = 'open'
      and t.reward_amount is not null
    limit 500
  loop
    perform public.reward_sync_crm_task(_id, _space);
  end loop;
  for _id in
    select t.id from public.worker_tasks t
    where t.worker_id = _worker and t.status <> 'done' and t.reward_amount is not null
    limit 500
  loop
    perform public.reward_sync_worker_task(_id, _space);
  end loop;
  for _id in
    select m.id from public.milestones m
    where m.user_id = _space and m.reward_worker_id = _worker and m.status = 'active'
    limit 200
  loop
    perform public.reward_sync_milestone(_id, _space);
  end loop;
  for _id in
    select d.id from public.deals d
    where d.user_id = _space and d.won_at is null and d.lost_at is null and d.reward_amount is not null
      and (d.created_by = _account
        or exists (select 1 from public.deal_assignees a where a.deal_id = d.id and a.assignee_id = _account))
    limit 500
  loop
    perform public.reward_sync_deal(_id, _space);
  end loop;
end;
$$;

create or replace function public.reward_plan_refs(_worker uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space uuid;
begin
  select p.space_id into _space from public.reward_person(_worker) p;
  if _space is null or not (_worker in (select public.my_worker_ids()) or public.reward_can_manage(_space, _worker)) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'system_key', t.system_key)
                       order by t.position)
      from public.contact_tables t where t.user_id = _space), '[]'::jsonb),
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'system_key', s.system_key,
                                          'is_won', s.is_won, 'is_lost', s.is_lost)
                       order by s.position)
      from public.pipeline_stages s where s.user_id = _space), '[]'::jsonb));
end;
$$;

-- "Try it" for the owner's plan reads the owner's own events.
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
  select p.space_id, p.account_id into _space, _account from public.reward_person(_worker) p;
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

-- The daily cron: the owner's "every month" rules and meetings held too.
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
    left join public.workers w on w.id = r.worker_id
    where r.kind = 'event' and r.active and r.definition -> 'event' ->> 'key' = 'time.month'
      and (w.status = 'active' or (w.id is null and r.worker_id = r.space_id))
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
        select 1 from public.reward_plan_rules r left join public.workers w on w.id = r.worker_id
        where r.space_id = b.space_id
          and (w.user_id = b.host_user_id or (w.id is null and r.worker_id = r.space_id and b.host_user_id = r.space_id)) and r.kind = 'event' and r.active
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
        select 1 from public.reward_plan_rules r left join public.workers w on w.id = r.worker_id
        where r.space_id = e.user_id
          and (w.user_id = e.actor_id or (w.id is null and r.worker_id = r.space_id and e.actor_id = r.space_id)) and r.kind = 'event' and r.active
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

create index if not exists reward_entries_worker_ref_idx on public.reward_entries (worker_ref)
  where worker_ref is not null;

-- -----------------------------------------------------------------------------
-- 3. Feedback only from settled accounts
-- -----------------------------------------------------------------------------

alter table public.profiles add column if not exists feedback_last_at timestamptz;
comment on column public.profiles.feedback_last_at is
  'When the account last answered or closed a request for its opinion (the satisfaction survey, the survey after a meeting; 32.3). The next one waits feedback_rules.interval_days. Written by the client on its own row.';

-- The thresholds (Administration → AI and Grady → Rules); the same checks as
-- feedbackRulesSchema in src/features/dashboard/feedback-gate.ts.
create or replace function public.valid_feedback_rules(_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(_value) = 'object'
    and (select count(*) from jsonb_object_keys(_value)) = 5
    and _value ?& array['min_account_days', 'min_active_days', 'min_records', 'interval_days', 'settle_seconds']
    and jsonb_typeof(_value -> 'min_account_days') = 'number'
    and jsonb_typeof(_value -> 'min_active_days') = 'number'
    and jsonb_typeof(_value -> 'min_records') = 'number'
    and jsonb_typeof(_value -> 'interval_days') = 'number'
    and jsonb_typeof(_value -> 'settle_seconds') = 'number'
    and (_value ->> 'min_account_days')::numeric between 0 and 365
    and (_value ->> 'min_account_days')::numeric = trunc((_value ->> 'min_account_days')::numeric)
    and (_value ->> 'min_active_days')::numeric between 0 and 30
    and (_value ->> 'min_active_days')::numeric = trunc((_value ->> 'min_active_days')::numeric)
    and (_value ->> 'min_records')::numeric between 0 and 100
    and (_value ->> 'min_records')::numeric = trunc((_value ->> 'min_records')::numeric)
    and (_value ->> 'interval_days')::numeric between 1 and 365
    and (_value ->> 'interval_days')::numeric = trunc((_value ->> 'interval_days')::numeric)
    and (_value ->> 'settle_seconds')::numeric between 0 and 3600
    and (_value ->> 'settle_seconds')::numeric = trunc((_value ->> 'settle_seconds')::numeric),
    false
  );
$$;

alter table public.app_settings drop constraint if exists app_settings_feedback_rules_valid;
alter table public.app_settings add constraint app_settings_feedback_rules_valid
  check (key <> 'feedback_rules' or public.valid_feedback_rules(value));

-- The thresholds in force: the stored ones, else the defaults of 32.3.
create or replace function public.feedback_rules()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.value from public.app_settings s
     where s.key = 'feedback_rules' and public.valid_feedback_rules(s.value)),
    '{"min_account_days": 30, "min_active_days": 10, "min_records": 5, "interval_days": 60, "settle_seconds": 120}'::jsonb
  );
$$;
revoke execute on function public.feedback_rules() from public, anon;
grant execute on function public.feedback_rules() to authenticated, service_role;

-- What the app decides a request for an opinion by, for the signed-in
-- account only: when it was made, on how many of the last 30 days (in its
-- zone) it had the app open, how many records it made itself (deals, sales
-- tasks, milestone tasks, contacts, notes; no samples; counted up to the
-- threshold), its last satisfaction answer, its last answer or close of any
-- request, and the thresholds.
create or replace function public.feedback_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      where t.user_id = _uid and not t.is_demo limit _cap) x)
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
$$;
revoke execute on function public.feedback_status() from public, anon;
grant execute on function public.feedback_status() to authenticated;

comment on function public.feedback_status() is
  'Whether the signed-in account is settled enough to be asked for its opinion (32.3): the facts and the thresholds; src/features/dashboard/feedback-gate.ts decides.';

-- The settings the administration writes: feedback_rules added (32.3).
create or replace function public.admin_set_app_setting(
  _key text,
  _value jsonb,
  _ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _old jsonb;
begin
  perform public.admin_require_owner();
  if _key = 'ai_caps' then
    if _value is null or not public.valid_ai_caps(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'error_alerts' then
    if _value is null or not public.valid_error_alerts(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'jarvis_rules' then
    if _value is null or not public.valid_jarvis_rules(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'grady_models' then
    if _value is null or not public.valid_grady_models(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'grady_chat' then
    if _value is null or not public.valid_grady_chat(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'showcase_mode' then
    if _value is null or not public.valid_showcase_mode(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'trash_retention' then
    if _value is null or not public.valid_trash_retention(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'calendar_sync' then
    if _value is null or not public.valid_calendar_sync(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'feedback_rules' then
    if _value is null or not public.valid_feedback_rules(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  elsif _key = 'admin_dashboard_default' then
    if _value is null or not public.dashboard_items_valid(_value) then
      raise exception 'invalid_value' using errcode = '22023';
    end if;
  else
    raise exception 'unknown_setting' using errcode = '22023';
  end if;

  select s.value into _old from public.app_settings s where s.key = _key for update;
  insert into public.app_settings (key, value, updated_at, updated_by)
  values (_key, _value, now(), _uid)
  on conflict (key) do update
    set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  insert into public.admin_audit (user_id, kind, target, ip_hash, detail)
  values (
    _uid, 'update', 'settings.' || _key, _ip_hash,
    case
      when _key = 'error_alerts' then jsonb_build_object(
        'key', _key,
        'from', public.error_alerts_audit(_old),
        'to', public.error_alerts_audit(_value))
      when _key = 'admin_dashboard_default' then jsonb_build_object(
        'key', _key,
        'from', case when _old is null then null else jsonb_build_object('widgets', jsonb_array_length(_old)) end,
        'to', jsonb_build_object('widgets', jsonb_array_length(_value)))
      else jsonb_build_object('key', _key, 'from', _old, 'to', _value)
    end
  );
  return _old;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. The FAQ from the guide's questions
-- -----------------------------------------------------------------------------

create table if not exists public.guide_faq (
  id uuid primary key default gen_random_uuid(),
  section text not null check (section ~ '^[A-Za-z]{1,40}$'),
  locale text not null check (locale ~ '^[a-z]{2}$'),
  question text not null check (char_length(question) between 1 and 200),
  question_norm text not null check (char_length(question_norm) between 1 and 300),
  answer jsonb not null
    check (jsonb_typeof(answer) = 'object' and octet_length(answer::text) <= 20000),
  edited_question text
    check (edited_question is null or char_length(btrim(edited_question)) between 1 and 200),
  edited_answer jsonb
    check (edited_answer is null or (jsonb_typeof(edited_answer) = 'object' and octet_length(edited_answer::text) <= 20000)),
  edited_at timestamptz,
  edited_by uuid references auth.users (id) on delete set null,
  published boolean not null default false,
  published_at timestamptz,
  internal_only boolean not null default true,
  asked integer not null default 0 check (asked >= 0),
  cached integer not null default 0 check (cached >= 0),
  helpful integer not null default 0 check (helpful >= 0),
  unhelpful integer not null default 0 check (unhelpful >= 0),
  created_at timestamptz not null default now(),
  last_asked_at timestamptz not null default now()
);

comment on table public.guide_faq is
  'One question to Grady''s guide (32.3) of a section and language, with the answer given (text and steps), how often asked, from the cache, the thumbs, the administrator''s corrected version (served to everyone) and whether it is published in the help. No account. Server only.';

create index if not exists guide_faq_section_idx on public.guide_faq (section, locale, last_asked_at desc);
create index if not exists guide_faq_published_idx on public.guide_faq (locale, section) where published;

alter table public.guide_faq enable row level security;
revoke all on table public.guide_faq from public, anon, authenticated;
grant select, insert, update, delete on table public.guide_faq to service_role;

alter table public.guide_questions
  add column if not exists faq_id uuid references public.guide_faq (id) on delete set null;
alter table public.guide_questions
  add column if not exists rating smallint check (rating is null or rating in (-1, 1));
alter table public.guide_questions
  add column if not exists rate_token uuid;
create index if not exists guide_questions_faq_idx on public.guide_questions (faq_id, created_at)
  where faq_id is not null;
create unique index if not exists guide_questions_rate_token_idx on public.guide_questions (rate_token)
  where rate_token is not null;
grant update on table public.guide_questions to service_role;

comment on column public.guide_questions.faq_id is 'The FAQ entry the question belongs to (32.3).';
comment on column public.guide_questions.rating is 'The asker''s thumb on the answer: 1 up, -1 down (32.3).';
comment on column public.guide_questions.rate_token is
  'A random token handed to the asker with the answer, to give the thumb once; never linked to an account.';

alter table public.guide_answers add column if not exists question_norm text
  check (question_norm is null or char_length(question_norm) between 1 and 300);
alter table public.guide_answers add column if not exists scope_key text
  check (scope_key is null or scope_key ~ '^[0-9a-f]{64}$');
alter table public.guide_answers add column if not exists rights text
  check (rights is null or char_length(rights) <= 4000);
create index if not exists guide_answers_scope_idx on public.guide_answers (scope_key, last_hit_at desc)
  where scope_key is not null;

comment on column public.guide_answers.scope_key is
  'SHA-256 of everything an answer depends on but the question (section, role, level, language, catalog version, sections they have): a reworded question is matched against the questions of the same scope (32.3).';
comment on column public.guide_answers.rights is
  'What of the elements the answer was made with the asker had ("key:1,key:0"): a reworded question is served only to someone with the same.';

-- One more ask of an entry: the counts and whether only internal accounts asked.
create or replace function public.guide_faq_asked(_id uuid, _cached boolean, _internal boolean)
returns void
language sql
set search_path = ''
as $$
  update public.guide_faq
  set asked = asked + 1,
      cached = cached + case when _cached then 1 else 0 end,
      internal_only = internal_only and coalesce(_internal, false),
      last_asked_at = now()
  where id = _id;
$$;
revoke all on function public.guide_faq_asked(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.guide_faq_asked(uuid, boolean, boolean) to service_role;

-- The asker's thumb: once per question, within a day, by the token they got.
create or replace function public.guide_question_rate(_token uuid, _rating smallint)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  _faq uuid;
begin
  if _token is null or _rating not in (-1, 1) then
    return false;
  end if;
  update public.guide_questions
  set rating = _rating
  where rate_token = _token and rating is null and created_at > now() - interval '1 day'
  returning faq_id into _faq;
  if not found then
    return false;
  end if;
  if _faq is not null then
    update public.guide_faq
    set helpful = helpful + case when _rating = 1 then 1 else 0 end,
        unhelpful = unhelpful + case when _rating = -1 then 1 else 0 end
    where id = _faq;
  end if;
  return true;
end;
$$;
revoke all on function public.guide_question_rate(uuid, smallint) from public, anon, authenticated;
grant execute on function public.guide_question_rate(uuid, smallint) to service_role;

-- Administration → Product → What people ask: the entries asked in the
-- period (days in the zone of the metrics), most asked first, with the counts of the period (internal accounts
-- left out unless asked for). Service role only.
create or replace function public.admin_guide_faq_list(
  _from date,
  _to date,
  _section text default null,
  _include_internal boolean default false,
  _limit integer default 50,
  _offset integer default 0
)
returns table (
  id uuid,
  section text,
  locale text,
  question text,
  edited_question text,
  answer jsonb,
  edited_answer jsonb,
  published boolean,
  internal_only boolean,
  asked_period bigint,
  cached_period bigint,
  asked integer,
  helpful integer,
  unhelpful integer,
  last_asked_at timestamptz,
  edited_at timestamptz,
  total bigint
)
language sql
stable
set search_path = ''
as $$
  with period as (
    select q.faq_id, count(*) as asked, count(*) filter (where q.cached) as cached
    from public.guide_questions q
    where q.faq_id is not null
      and q.created_at >= (_from::timestamp at time zone public.metrics_timezone())
      and q.created_at < ((_to + 1)::timestamp at time zone public.metrics_timezone())
      and (_include_internal or not q.internal)
    group by q.faq_id
  )
  select f.id, f.section, f.locale, f.question, f.edited_question, f.answer, f.edited_answer,
         f.published, f.internal_only, p.asked, p.cached, f.asked, f.helpful, f.unhelpful,
         f.last_asked_at, f.edited_at, count(*) over ()
  from public.guide_faq f
  join period p on p.faq_id = f.id
  where _section is null or f.section = _section
  order by p.asked desc, f.last_asked_at desc, f.id
  limit least(greatest(coalesce(_limit, 50), 1), 200)
  offset greatest(coalesce(_offset, 0), 0);
$$;
revoke all on function public.admin_guide_faq_list(date, date, text, boolean, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_guide_faq_list(date, date, text, boolean, integer, integer)
  to service_role;

-- The administrator's version of an entry (question and answer, null = the
-- original) and whether it is published. The owner or a full admin with a
-- live session and aal2; audited without the texts.
create or replace function public.admin_guide_faq_save(
  _id uuid,
  _question text,
  _answer jsonb,
  _published boolean,
  _ip_hash text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _old public.guide_faq;
  _q text := nullif(btrim(coalesce(_question, '')), '');
begin
  perform public.admin_require_owner();
  select * into _old from public.guide_faq where id = _id for update;
  if _old.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if _q is not null and char_length(_q) > 200 then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  if _answer is not null and (jsonb_typeof(_answer) <> 'object' or octet_length(_answer::text) > 20000
      or coalesce(btrim(_answer ->> 'answer'), '') = '') then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  update public.guide_faq
  set edited_question = _q,
      edited_answer = _answer,
      edited_at = case
        when _q is distinct from _old.edited_question or _answer is distinct from _old.edited_answer then now()
        else edited_at end,
      edited_by = case
        when _q is distinct from _old.edited_question or _answer is distinct from _old.edited_answer then auth.uid()
        else edited_by end,
      published = coalesce(_published, published),
      published_at = case
        when coalesce(_published, published) and not _old.published then now()
        when not coalesce(_published, published) then null
        else published_at end
  where id = _id;
  insert into public.admin_audit (user_id, kind, target, ip_hash, detail)
  values (
    auth.uid(), 'update', 'settings.guide_faq', _ip_hash,
    jsonb_build_object(
      'faq', _id,
      'edited', _q is distinct from _old.edited_question or _answer is distinct from _old.edited_answer,
      'published', jsonb_build_object('from', _old.published, 'to', coalesce(_published, _old.published)))
  );
end;
$$;
revoke all on function public.admin_guide_faq_save(uuid, text, jsonb, boolean, text) from public, anon;
grant execute on function public.admin_guide_faq_save(uuid, text, jsonb, boolean, text) to authenticated;

create or replace function public.admin_guide_faq_delete(_id uuid, _ip_hash text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_require_owner();
  delete from public.guide_faq where id = _id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.admin_audit (user_id, kind, target, ip_hash, detail)
  values (auth.uid(), 'update', 'settings.guide_faq', _ip_hash, jsonb_build_object('faq', _id, 'deleted', true));
end;
$$;
revoke all on function public.admin_guide_faq_delete(uuid, text) from public, anon;
grant execute on function public.admin_guide_faq_delete(uuid, text) to authenticated;

-- Retention: as in 30.8, and entries nobody published nor asked for 13 months.
create or replace function public.purge_guide()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  removed integer;
  stale integer;
  faq integer;
begin
  delete from public.guide_questions where created_at < now() - interval '13 months';
  get diagnostics removed = row_count;
  delete from public.guide_answers where last_hit_at < now() - interval '60 days';
  get diagnostics stale = row_count;
  delete from public.guide_faq where not published and last_asked_at < now() - interval '13 months';
  get diagnostics faq = row_count;
  return removed + stale + faq;
end;
$$;

insert into public.analytics_event_catalog (event, section, active) values
  ('guide_answer_rated', 'jarvis', false),
  ('guide_faq_opened', 'jarvis', false)
on conflict (event) do nothing;

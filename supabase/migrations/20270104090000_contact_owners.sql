-- =============================================================================
-- The owner of a contact and the people it is given to (step 36.1)
--   * contacts.owner_id: who the contact belongs to, a member of the space
--     (its owner or an active worker); a new contact is its maker's
--     (contacts_owner_guard; a worker's contact is always their own). Only
--     the owner of the space changes it. Older contacts are filled by the
--     next migration; until then, and wherever it is null, the owner is the
--     maker or the owner of the space: coalesce(owner_id, created_by, user_id).
--   * contact_assignees: the people a contact is given to (who and when).
--     Written only through the functions below, by the owner of the space,
--     and by the database's own top-up.
--   * worker_data_scopes.contacts_own: "Which contacts they see" = All
--     (false, the default: exactly as before) or Only their own (owned,
--     given to them, or on a deal they are on). Restrictive policies on top
--     of 32.1 on contacts, their table entries, history and moves, and on
--     deals (a deal with someone else's contact only for its people). The
--     functions that reach records past the row policies follow: search,
--     the timeline, the trash, sales tasks, the visibility of a deal.
--   * worker_data_scopes.refill_table / refill_target: "Keep N contacts of
--     table X" (off by default): when the worker moves a contact given to
--     them out of X, the database gives them the next unclaimed ones.
--   * One notification per batch (contacts_assigned, with the count), merged
--     into an unread one of the last 12 hours.
--   * contacts_import(): up to 500 contacts at once with an owner, people,
--     a table and the duplicate check (phone, e-mail, name + address).
-- Additive only: new table, columns, functions and policies; functions
-- replaced with the same signatures; the contact_list view gains columns at
-- its end. Workers without the new choice see exactly what they saw.
-- =============================================================================

-- Loads pg_trgm in this session, so the threshold of search_matches is known.
select extensions.similarity('', '');

-- -----------------------------------------------------------------------------
-- 1. The owner of a contact
-- -----------------------------------------------------------------------------

alter table public.contacts
  add column if not exists owner_id uuid references auth.users (id) on delete set null;
comment on column public.contacts.owner_id is
  'Who the contact belongs to (36.1): the owner of the space or an active worker. Null = its maker, else the owner of the space.';
create index if not exists contacts_owner_idx on public.contacts (user_id, owner_id);

/** The owner of the space or an active worker of it. Internal. */
create or replace function public.contact_person_ok(_space uuid, _person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    _space is not null and _person is not null and (
      _person = _space
      or exists (
        select 1 from public.memberships m
        where m.space_id = _space and m.user_id = _person
          and m.role = 'worker' and m.status = 'active'
      )
    ),
    false
  );
$$;
revoke execute on function public.contact_person_ok(uuid, uuid) from public, anon, authenticated;

-- A new contact is its maker's (a worker's always their own); the owner of
-- the space may name another member. Only the owner of the space changes it.
-- Errors: contact_owner_denied, contact_owner_not_member.
create or replace function public.contacts_owner_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if _uid is not null and _uid <> new.user_id then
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
  if _uid is not null and _uid <> new.user_id then
    raise exception 'contact_owner_denied' using errcode = '42501';
  end if;
  new.owner_id := coalesce(new.owner_id, new.user_id);
  if not public.contact_person_ok(new.user_id, new.owner_id) then
    raise exception 'contact_owner_not_member' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.contacts_owner_guard() from public, anon, authenticated;

drop trigger if exists contacts_owner_guard on public.contacts;
create trigger contacts_owner_guard
  before insert or update on public.contacts
  for each row execute function public.contacts_owner_guard();

-- -----------------------------------------------------------------------------
-- 2. The people a contact is given to
-- -----------------------------------------------------------------------------

create table public.contact_assignees (
  contact_id uuid not null references public.contacts (id) on delete cascade,
  assignee_id uuid not null references auth.users (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  assigned_by uuid references auth.users (id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (contact_id, assignee_id)
);
comment on table public.contact_assignees is
  'The people a contact is given to (36.1). user_id = the space. Written only by contacts_assign() and the other functions of 36.1.';
create index contact_assignees_space_person_idx on public.contact_assignees (user_id, assignee_id);
create index contact_assignees_person_idx on public.contact_assignees (assignee_id);

alter table public.contact_assignees enable row level security;
-- Whoever sees the contact sees who has it; the owner of the space all of them.
create policy contact_assignees_select on public.contact_assignees
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.contacts c where c.id = contact_id)
  );
revoke all on public.contact_assignees from anon, authenticated;
grant select on public.contact_assignees to authenticated;
grant all on public.contact_assignees to service_role;

create trigger contact_assignees_writable
  before insert or update or delete on public.contact_assignees
  for each row execute function public.enforce_workspace_writable('user_id');

-- -----------------------------------------------------------------------------
-- 3. "Which contacts they see" and "keep N contacts of a table"
-- -----------------------------------------------------------------------------

alter table public.worker_data_scopes
  add column if not exists contacts_own boolean not null default false,
  add column if not exists refill_table uuid,
  add column if not exists refill_target integer;
alter table public.worker_data_scopes
  drop constraint if exists worker_data_scopes_refill_target;
alter table public.worker_data_scopes
  add constraint worker_data_scopes_refill_target
  check (refill_target is null or refill_target between 1 and 500);
comment on column public.worker_data_scopes.contacts_own is
  'Which contacts the worker sees (36.1): false = all their tables allow (as before), true = only their own (owned, given to them, or on a deal they are on).';
comment on column public.worker_data_scopes.refill_table is
  'Keep the worker at refill_target contacts of this table (36.1); off while either is null.';

-- Body as in 20261221090000_worker_access_scopes.sql, plus the table to top up from.
create or replace function public.worker_data_scopes_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select w.owner_id into new.owner_id from public.workers w where w.id = new.worker_id;
  if new.owner_id is null then
    raise exception 'worker_not_found' using errcode = 'P0001';
  end if;
  if new.contact_tables is not null then
    new.contact_tables := array(
      select t.id from public.contact_tables t
      where t.user_id = new.owner_id and t.id = any (new.contact_tables)
      order by t.position, t.id
    );
  end if;
  if new.move_tables is not null then
    new.move_tables := array(
      select t.id from public.contact_tables t
      where t.user_id = new.owner_id and t.id = any (new.move_tables)
      order by t.position, t.id
    );
  end if;
  if new.pipeline_stages is not null then
    new.pipeline_stages := array(
      select s.id from public.pipeline_stages s
      where s.user_id = new.owner_id and s.id = any (new.pipeline_stages)
      order by s.position, s.id
    );
  end if;
  -- 36.1: only a table of the worker's own company.
  if new.refill_table is not null and not exists (
    select 1 from public.contact_tables t
    where t.id = new.refill_table and t.user_id = new.owner_id
  ) then
    new.refill_table := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.worker_data_scopes_guard() from public, anon, authenticated;

-- Companies where the account sees only its own contacts.
create or replace function public.scope_own_contact_spaces()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.space_id), '{}'::uuid[])
  from public.memberships m
  join public.worker_data_scopes s on s.worker_id = m.worker_id
  where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
    and s.contacts_own;
$$;
revoke execute on function public.scope_own_contact_spaces() from public, anon;
grant execute on function public.scope_own_contact_spaces() to authenticated, service_role;

/**
 * Whether the contact is the signed-in account's own: it owns it (`_owner` =
 * coalesce(owner_id, created_by, user_id) of the row, passed by the policies
 * so a contact being inserted counts; null = looked up), it is given to it,
 * or it is on a deal the account is on.
 */
create or replace function public.contact_is_mine(_contact uuid, _owner uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() is not null and (
      coalesce(
        _owner,
        (select coalesce(c.owner_id, c.created_by, c.user_id) from public.contacts c where c.id = _contact)
      ) = auth.uid()
      or exists (
        select 1 from public.contact_assignees a
        where a.contact_id = _contact and a.assignee_id = auth.uid()
      )
      or exists (
        select 1 from public.deal_contacts dc
        join public.deals d on d.id = dc.deal_id
        where dc.contact_id = _contact
          and d.deleted_at is null
          and (
            d.assignee_id = auth.uid()
            or exists (
              select 1 from public.deal_assignees da
              where da.deal_id = d.id and da.assignee_id = auth.uid()
            )
          )
      )
    ),
    false
  );
$$;
revoke execute on function public.contact_is_mine(uuid, uuid) from public, anon;
grant execute on function public.contact_is_mine(uuid, uuid) to authenticated, service_role;

/**
 * A deal the account sees with "only their own contacts": it is on the deal,
 * or no contact of the deal is someone else's. `_assignee` is the deal's
 * assignee_id (the row's own, so a deal being inserted counts).
 */
create or replace function public.deal_contacts_mine(_deal uuid, _assignee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() is not null and (
      _assignee = auth.uid()
      or exists (
        select 1 from public.deal_assignees da
        where da.deal_id = _deal and da.assignee_id = auth.uid()
      )
      or not exists (
        select 1 from public.deal_contacts dc
        join public.contacts c on c.id = dc.contact_id
        where dc.deal_id = _deal
          and coalesce(c.owner_id, c.created_by, c.user_id) is distinct from auth.uid()
          and not exists (
            select 1 from public.contact_assignees a
            where a.contact_id = c.id and a.assignee_id = auth.uid()
          )
      )
    ),
    false
  );
$$;
revoke execute on function public.deal_contacts_mine(uuid, uuid) from public, anon;
grant execute on function public.deal_contacts_mine(uuid, uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. "Only their own" on top of the section policies and of 32.1
-- -----------------------------------------------------------------------------

drop policy if exists contacts_scope_own_select on public.contacts;
create policy contacts_scope_own_select on public.contacts
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(id, coalesce(owner_id, created_by, user_id))
  );
drop policy if exists contacts_scope_own_update on public.contacts;
create policy contacts_scope_own_update on public.contacts
  as restrictive for update to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(id, coalesce(owner_id, created_by, user_id))
  );
drop policy if exists contacts_scope_own_delete on public.contacts;
create policy contacts_scope_own_delete on public.contacts
  as restrictive for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(id, coalesce(owner_id, created_by, user_id))
  );

drop policy if exists contact_table_entries_scope_own_select on public.contact_table_entries;
create policy contact_table_entries_scope_own_select on public.contact_table_entries
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );

-- The history goes with the contact, except what is a deal's history the account sees.
drop policy if exists contact_activities_scope_own_select on public.contact_activities;
create policy contact_activities_scope_own_select on public.contact_activities
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or (contact_id is not null and public.contact_is_mine(contact_id))
    or (deal_id is not null and public.deal_entry_visible(deal_id))
  );

drop policy if exists contact_table_moves_scope_own_select on public.contact_table_moves;
create policy contact_table_moves_scope_own_select on public.contact_table_moves
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );

-- A deal with someone else's contact only for the people on it.
drop policy if exists deals_scope_own_contacts_select on public.deals;
create policy deals_scope_own_contacts_select on public.deals
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.deal_contacts_mine(id, assignee_id)
  );
drop policy if exists deals_scope_own_contacts_update on public.deals;
create policy deals_scope_own_contacts_update on public.deals
  as restrictive for update to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.deal_contacts_mine(id, assignee_id)
  );
drop policy if exists deals_scope_own_contacts_delete on public.deals;
create policy deals_scope_own_contacts_delete on public.deals
  as restrictive for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.deal_contacts_mine(id, assignee_id)
  );

-- -----------------------------------------------------------------------------
-- 5. Where records are reached past the row policies
-- -----------------------------------------------------------------------------

-- Body as in 20261221090000_worker_access_scopes.sql, plus "only their own
-- contacts" (36.1). Used by search, deal history, notifications, the timeline.
create or replace function public.scope_deal_visible(_deal uuid, _space uuid, _assignee uuid, _stage uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() = _space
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
$$;
revoke execute on function public.scope_deal_visible(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.scope_deal_visible(uuid, uuid, uuid, uuid) to authenticated, service_role;

-- Body as in 20261221090000_worker_access_scopes.sql, plus "only their own contacts".
create or replace function public.crm_task_target_visible(_owner uuid, _deal uuid, _contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() = _owner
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
$$;

-- Body as in 20261226091000_k32_worker_scope_reach.sql, plus "only their own contacts".
create or replace function public.trash_may_delete(_kind text, _id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      _space = _uid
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
      _space = _uid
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
$$;
revoke execute on function public.trash_may_delete(text, uuid) from public, anon, authenticated;

-- Body as in 20261226091000_k32_worker_scope_reach.sql, plus "only their own contacts".
create or replace function public.activity_masked_scope(
  _space uuid,
  _kind text,
  _object uuid,
  _summary jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _out jsonb := public.activity_masked(_space, _kind, _summary);
  _hide boolean := false;
  _created_by uuid;
  _deal public.deals;
  _own boolean;
begin
  if auth.uid() is null or _space = auth.uid() or _object is null then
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
$$;
revoke execute on function public.activity_masked_scope(uuid, text, uuid, jsonb) from public, anon, authenticated;

-- "Allow" from a request opens the whole section: also every contact (36.1).
-- Body as in 20261221090000_worker_access_scopes.sql.
create or replace function public.section_access_approve(_worker uuid, _section text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _account uuid;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select w.user_id into _account from public.workers w
  where w.id = _worker and w.owner_id = _uid;
  if not found
     or _section not in (
       'milestones', 'contacts', 'pipeline', 'tasks', 'cold_calling', 'calendar',
       'scheduler', 'finance', 'invoices', 'company'
     ) then
    raise exception 'access_request_target' using errcode = 'P0001';
  end if;

  insert into public.worker_permission_grants (owner_id, worker_id, section, action, allowed)
  select _uid, _worker, c.section, c.action, true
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
  where n.user_id = _uid and n.kind = 'access_requested'
    and n.worker_id = _worker and n.section = _section;

  if _account is not null then
    insert into public.account_notifications (user_id, kind, space_id, actor_id, section)
    values (_account, 'access_granted', _uid, _uid, _section);
  end if;
  return true;
end;
$$;
revoke execute on function public.section_access_approve(uuid, text) from public, anon;
grant execute on function public.section_access_approve(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. The list carries the owner and the people (for "View as" and the screens)
--    Body as in 20261220090000_contact_emails.sql, two columns at the end.
-- -----------------------------------------------------------------------------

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
  ) as assignee_ids
from public.contacts c
left join public.contact_table_entries e
  on e.contact_id = c.id and e.user_id = c.user_id;

-- -----------------------------------------------------------------------------
-- 7. Giving contacts to people (the owner of the space)
-- -----------------------------------------------------------------------------

alter table public.account_notifications drop constraint account_notifications_kind_check;
alter table public.account_notifications add constraint account_notifications_kind_check
  check (kind in (
    'invite_accepted', 'invite_declined', 'worker_left', 'invite_requested',
    'note_shared', 'notes_transferred',
    'calendar_shared', 'calendar_share_requested', 'calendar_share_approved',
    'calendar_share_declined', 'calendar_invite', 'booking_scheduled',
    'access_requested', 'access_granted',
    'deal_mention',
    'task_assigned', 'task_comment', 'task_mention', 'task_due_changed',
    'task_due_soon', 'task_overdue', 'task_review', 'task_review_resolved',
    'task_unblocked', 'task_blocked',
    'contacts_assigned'
  ));

/**
 * One notification per batch: "N contacts were given to you". An unread one
 * of the same company from the last 12 hours grows instead of a new one, so
 * a top-up after every call never floods the bell. Nothing to the one who
 * gave them to themself. Internal.
 */
create or replace function public.contacts_assigned_notify(
  _space uuid,
  _person uuid,
  _count integer,
  _actor uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _merged uuid;
begin
  if coalesce(_count, 0) <= 0 or _person is null or _person = _actor then
    return;
  end if;
  update public.account_notifications n
  set item_count = coalesce(n.item_count, 0) + _count, created_at = now()
  where n.id = (
    select n2.id from public.account_notifications n2
    where n2.user_id = _person and n2.kind = 'contacts_assigned'
      and n2.space_id = _space and n2.read_at is null
      and n2.created_at > now() - interval '12 hours'
    order by n2.created_at desc
    limit 1
  )
  returning n.id into _merged;
  if _merged is null then
    insert into public.account_notifications (user_id, kind, space_id, actor_id, item_count)
    values (_person, 'contacts_assigned', _space, _actor, _count);
  end if;
end;
$$;
revoke execute on function public.contacts_assigned_notify(uuid, uuid, integer, uuid) from public, anon, authenticated;

/**
 * Nobody has the contact yet: no member of the space has it given, and its
 * owner is the owner of the space (or someone who left). Internal.
 */
create or replace function public.contact_unclaimed(_contact uuid, _owner uuid, _space uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (_owner is null or _owner = _space or not public.contact_person_ok(_space, _owner))
    and not exists (
      select 1 from public.contact_assignees a
      where a.contact_id = _contact and public.contact_person_ok(_space, a.assignee_id)
    );
$$;
revoke execute on function public.contact_unclaimed(uuid, uuid, uuid) from public, anon, authenticated;

/**
 * Contacts of a space by a filter, oldest first: a table, a city, a tag, only
 * those nobody has. Internal (contacts_pick checks who asks).
 */
create or replace function public.contacts_filter_ids(
  _space uuid,
  _table uuid,
  _city text,
  _tag text,
  _unclaimed boolean,
  _limit integer
)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.contacts c
  left join public.contact_table_entries e on e.contact_id = c.id and e.user_id = c.user_id
  where c.user_id = _space
    and c.deleted_at is null
    and not c.is_demo
    and (_table is null or e.table_id = _table)
    and (
      nullif(btrim(coalesce(_city, '')), '') is null
      or lower(btrim(coalesce(c.city, ''))) = lower(btrim(_city))
    )
    and (
      nullif(btrim(coalesce(_tag, '')), '') is null
      or exists (select 1 from unnest(c.tags) t where lower(t) = lower(btrim(_tag)))
    )
    and (
      not coalesce(_unclaimed, false)
      or public.contact_unclaimed(c.id, coalesce(c.owner_id, c.created_by, c.user_id), _space)
    )
  order by c.created_at, c.id
  limit least(greatest(coalesce(_limit, 100), 1), 5000);
$$;
revoke execute on function public.contacts_filter_ids(uuid, uuid, text, text, boolean, integer) from public, anon, authenticated;

/** The owner of the space picks contacts by a filter (for "assign by filter"). Errors: contact_assign_denied. */
create or replace function public.contacts_pick(
  _space uuid,
  _table uuid default null,
  _city text default null,
  _tag text default null,
  _unclaimed boolean default false,
  _limit integer default 100
)
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or _space is distinct from auth.uid() then
    raise exception 'contact_assign_denied' using errcode = '42501';
  end if;
  return query select * from public.contacts_filter_ids(_space, _table, _city, _tag, _unclaimed, _limit);
end;
$$;
revoke execute on function public.contacts_pick(uuid, uuid, text, text, boolean, integer) from public, anon;
grant execute on function public.contacts_pick(uuid, uuid, text, text, boolean, integer) to authenticated;

/**
 * Gives contacts of the space to people (members of it), once each; one
 * notification per person. Only the owner of the space. Returns how many
 * new assignments. Errors: not_signed_in, contact_assign_denied,
 * contact_assign_too_many, contact_person_not_member, read_only.
 */
create or replace function public.contacts_assign(_space uuid, _contacts uuid[], _people uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _person uuid;
  _added integer;
  _total integer := 0;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if _space is distinct from _uid then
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
$$;
revoke execute on function public.contacts_assign(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.contacts_assign(uuid, uuid[], uuid[]) to authenticated;

/** Takes contacts away from people (null = from everyone). Only the owner of the space. */
create or replace function public.contacts_unassign(_space uuid, _contacts uuid[], _people uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _removed integer;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if _space is distinct from _uid then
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
$$;
revoke execute on function public.contacts_unassign(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.contacts_unassign(uuid, uuid[], uuid[]) to authenticated;

/** A new owner of contacts (a member of the space). Only the owner of the space. */
create or replace function public.contacts_set_owner(_space uuid, _contacts uuid[], _owner uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _changed integer;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if _space is distinct from _uid then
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
$$;
revoke execute on function public.contacts_set_owner(uuid, uuid[], uuid) from public, anon;
grant execute on function public.contacts_set_owner(uuid, uuid[], uuid) to authenticated;

/**
 * "Give N more unreached": the next N contacts of a table nobody has, to one
 * person. Only the owner of the space. Errors as contacts_assign, and
 * contact_table_not_found.
 */
create or replace function public.contacts_assign_next(_space uuid, _person uuid, _table uuid, _count integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if _space is distinct from auth.uid() then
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
$$;
revoke execute on function public.contacts_assign_next(uuid, uuid, uuid, integer) from public, anon;
grant execute on function public.contacts_assign_next(uuid, uuid, uuid, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Keeping a worker at N contacts of a table
-- -----------------------------------------------------------------------------

/**
 * Tops a worker up to their target: as many unclaimed contacts of the table
 * as they lack (contacts given to them that are still in it). Nothing while
 * off, for someone not active, or in a company that is read only. Internal.
 */
create or replace function public.contact_refill(_worker uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _table uuid;
  _target integer;
  _account uuid;
  _have integer;
  _added integer;
begin
  select s.owner_id, s.refill_table, s.refill_target, w.user_id
  into _space, _table, _target, _account
  from public.worker_data_scopes s
  join public.workers w on w.id = s.worker_id
  where s.worker_id = _worker and w.status = 'active';
  if _space is null or _table is null or _target is null or _account is null
     or not public.contact_person_ok(_space, _account)
     or public.workspace_read_only(_space) then
    return 0;
  end if;
  select count(*) into _have
  from public.contact_assignees a
  join public.contact_table_entries e on e.contact_id = a.contact_id and e.user_id = a.user_id
  join public.contacts c on c.id = a.contact_id
  where a.user_id = _space and a.assignee_id = _account
    and e.table_id = _table and c.deleted_at is null;
  if _have >= _target then
    return 0;
  end if;
  insert into public.contact_assignees (contact_id, assignee_id, user_id, assigned_by)
  select f.id, _account, _space, _space
  from public.contacts_filter_ids(_space, _table, null, null, true, _target - _have) as f(id)
  on conflict (contact_id, assignee_id) do nothing;
  get diagnostics _added = row_count;
  perform public.contacts_assigned_notify(_space, _account, _added, _space);
  return _added;
end;
$$;
revoke execute on function public.contact_refill(uuid) from public, anon, authenticated;

-- A contact given to a worker leaves the table they are kept at: the next one.
create or replace function public.contact_table_entries_refill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _worker uuid;
begin
  for _worker in
    select s.worker_id
    from public.worker_data_scopes s
    join public.workers w on w.id = s.worker_id
    join public.contact_assignees a on a.contact_id = new.contact_id and a.assignee_id = w.user_id
    where s.owner_id = new.user_id
      and s.refill_table = old.table_id
      and s.refill_target is not null
      and w.status = 'active'
  loop
    perform public.contact_refill(_worker);
  end loop;
  return new;
end;
$$;
revoke execute on function public.contact_table_entries_refill() from public, anon, authenticated;

drop trigger if exists contact_table_entries_refill on public.contact_table_entries;
create trigger contact_table_entries_refill
  after update of table_id on public.contact_table_entries
  for each row
  when (old.table_id is distinct from new.table_id)
  execute function public.contact_table_entries_refill();

-- Switching the top-up on (or raising it) fills the worker up at once.
create or replace function public.worker_data_scopes_refill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.refill_table is not null and new.refill_target is not null then
    perform public.contact_refill(new.worker_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.worker_data_scopes_refill() from public, anon, authenticated;

drop trigger if exists worker_data_scopes_refill on public.worker_data_scopes;
create trigger worker_data_scopes_refill
  after insert or update of refill_table, refill_target on public.worker_data_scopes
  for each row execute function public.worker_data_scopes_refill();

-- -----------------------------------------------------------------------------
-- 9. Importing many contacts at once
-- -----------------------------------------------------------------------------

-- Body as in 20260924120000_contacts.sql: a contact lands in Unreached, or in
-- the table an import of 36.1 names for this transaction (same company only).
create or replace function public.contacts_place_in_unreached()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _table uuid;
  _wanted text := nullif(current_setting('gradus.place_table', true), '');
begin
  if _wanted is not null then
    select id into _table from public.contact_tables
    where id = _wanted::uuid and user_id = new.user_id;
  end if;
  if _table is null then
    select id into _table from public.contact_tables
    where user_id = new.user_id and system_key = 'unreached';
  end if;
  if _table is not null then
    insert into public.contact_table_entries (user_id, contact_id, table_id)
    values (new.user_id, new.id, _table)
    on conflict (user_id, contact_id) do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.contacts_place_in_unreached() from public, anon;

/**
 * Up to 500 contacts into a table of the space at once (the import of a file
 * in the app, import_contacts of Grady and the connected apps). Each row:
 * { company_name, first_name, last_name, email, phone (E.164), website,
 * address, city, postal_code, notes, tags[] }. A row without a name fails; a
 * row matching a contact of the company (phone, e-mail, name + address) is a
 * duplicate. The owner of the space names the owner and the people; a
 * worker (contacts: create) imports their own, into a table they see.
 * Returns { created, duplicates, failed, errors: [{ row, code }] }.
 * Errors: not_signed_in, contact_import_denied, contact_assign_denied,
 * contact_import_too_many, contact_person_not_member,
 * contact_table_not_found, contact_scope_denied, read_only.
 */
create or replace function public.contacts_import(
  _space uuid,
  _rows jsonb,
  _table uuid default null,
  _owner uuid default null,
  _assignees uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
     or not (_space = _uid or _space = any (public.permitted_spaces('contacts', 'create'))) then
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
  _is_owner := _space = _uid;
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
$$;
revoke execute on function public.contacts_import(uuid, jsonb, uuid, uuid, uuid[]) from public, anon;
grant execute on function public.contacts_import(uuid, jsonb, uuid, uuid, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 10. The events of 36.1 (mirrors src/lib/analytics/events.ts)
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('contacts_assigned', 'contacts', true),
  ('contacts_unassigned', 'contacts', true),
  ('contact_owner_changed', 'contacts', true),
  ('contacts_imported', 'contacts', true),
  ('worker_contact_refill_saved', 'workers', true)
on conflict (event) do nothing;

-- -----------------------------------------------------------------------------
-- 11. Search ranks only the contacts in sight (search_matches of
--     20270101090000_username_for_everyone.sql, plus "only their own"; deals
--     follow through scope_deal_visible above)
-- -----------------------------------------------------------------------------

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
  _owner boolean := _uid = auth.uid();
  _scoped boolean := not (_uid = auth.uid()) and _uid = any (public.scope_contact_spaces());
  _tables uuid[] := public.scope_contact_tables();
  -- 36.1: with "only their own contacts", only those.
  _own boolean := not (_uid = auth.uid()) and _uid = any (public.scope_own_contact_spaces());
  -- 34.1: milestones and their tasks as shared, and the tasks assigned to the account.
  _milestones uuid[] := case when _uid = auth.uid() then '{}'::uuid[]
    else public.milestone_reach('view') || public.milestone_assigned() end;
  _tasks uuid[] := case when _uid = auth.uid() then '{}'::uuid[] else public.task_reach() end;
  _reach_milestones uuid[] := case when _uid = auth.uid() then '{}'::uuid[]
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
    when 'worker' then _uid = auth.uid()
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
$function$
;

revoke execute on function public.search_matches(text, text, text[], text, integer) from public, anon;
grant execute on function public.search_matches(text, text, text[], text, integer) to authenticated, service_role;

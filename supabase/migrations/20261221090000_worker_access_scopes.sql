-- =============================================================================
-- Rights that are clear the first time (step 32.1)
--   * worker_data_scopes: which records a worker sees, not only what they may
--     do with them. One row per worker (no row = everything the rights open):
--       contact_tables  - the contact tables they see (Contacts and Cold
--                         Calling share them); null = all
--       move_tables     - where they may move a contact; null = anywhere
--       pipeline_stages - the stages whose deals they see; null = all
--     The owner writes, the worker reads their own (their app shapes itself
--     by it); ids of another space are dropped by the guard. Mirrors
--     src/features/workers/data-scope.ts.
--   * restrictive policies add the scope on top of the section policies:
--     contacts (and their activities, moves and table entries) only in the
--     tables they see, or on a deal they see, or just created by them; the
--     tables and fields only those they see or may move into; deals only in
--     the stages they see. Everything that reads with the user's client
--     (lists, search, Grady, MCP, widgets, exports, chips in messages)
--     follows. contact_table_entries_scope_guard keeps move_contact() to
--     contacts they see and tables they may move into.
--   * crm_task_target_visible() knows the scope (a task of a contact or deal
--     they cannot see is not theirs to see through it).
--   * Asking for access (section_access_request) and granting it with one
--     click (section_access_approve: the whole section = "all"), both in the
--     bell (account_notifications: access_requested, access_granted, section).
--   * worker_nav_defaults: the menu the owner sets as a worker's default
--     (shape of user_settings.nav_prefs); the worker's own choice wins.
-- Additive only: new tables, columns, functions and policies; one function
-- (crm_task_target_visible) replaced with the same signature.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. worker_data_scopes
-- -----------------------------------------------------------------------------

create table public.worker_data_scopes (
  worker_id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  contact_tables uuid[],
  move_tables uuid[],
  pipeline_stages uuid[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (worker_id, owner_id) references public.workers (id, owner_id) on delete cascade,
  constraint worker_data_scopes_sizes check (
    coalesce(cardinality(contact_tables), 0) <= 100
    and coalesce(cardinality(move_tables), 0) <= 100
    and coalesce(cardinality(pipeline_stages), 0) <= 100
  )
);
comment on table public.worker_data_scopes is
  'Which records a worker sees (32.1): contact tables, tables they may move contacts into, pipeline stages; null = all. The owner writes, the worker reads their own.';
create index worker_data_scopes_owner_idx on public.worker_data_scopes (owner_id);

create trigger set_updated_at before update on public.worker_data_scopes
  for each row execute function public.set_updated_at();

-- Only tables and stages of the worker's own company, each once.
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
  return new;
end;
$$;
revoke execute on function public.worker_data_scopes_guard() from public, anon, authenticated;

create trigger worker_data_scopes_guard
  before insert or update on public.worker_data_scopes
  for each row execute function public.worker_data_scopes_guard();

alter table public.worker_data_scopes enable row level security;
create policy worker_data_scopes_owner_all on public.worker_data_scopes
  for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy worker_data_scopes_worker_select on public.worker_data_scopes
  for select to authenticated
  using (worker_id in (select public.my_worker_ids()));
revoke all on public.worker_data_scopes from anon;

-- The worker's app hears a changed scope at once, like a changed right.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename = 'worker_data_scopes'
     )
  then
    alter publication supabase_realtime add table public.worker_data_scopes;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. What the signed-in account's scopes are (one array per statement)
-- -----------------------------------------------------------------------------

-- Companies where the account works with only some contact tables.
create or replace function public.scope_contact_spaces()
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
    and s.contact_tables is not null;
$$;

-- The contact tables the account sees in those companies.
create or replace function public.scope_contact_tables()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct t.id), '{}'::uuid[])
  from public.memberships m
  join public.worker_data_scopes s on s.worker_id = m.worker_id
  cross join lateral unnest(s.contact_tables) as t(id)
  where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
    and s.contact_tables is not null;
$$;

-- Companies where the list of tables itself is limited: some tables seen and
-- moves only into some (moving anywhere needs every table's name and fields).
create or replace function public.scope_table_spaces()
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
    and s.contact_tables is not null and s.move_tables is not null;
$$;

-- The tables the account sees or may move into in those companies.
create or replace function public.scope_reachable_tables()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct t.id), '{}'::uuid[])
  from public.memberships m
  join public.worker_data_scopes s on s.worker_id = m.worker_id
  cross join lateral unnest(s.contact_tables || s.move_tables) as t(id)
  where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
    and s.contact_tables is not null and s.move_tables is not null;
$$;

-- Companies where the account sees the deals of only some stages.
create or replace function public.scope_stage_spaces()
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
    and s.pipeline_stages is not null;
$$;

create or replace function public.scope_stages()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct t.id), '{}'::uuid[])
  from public.memberships m
  join public.worker_data_scopes s on s.worker_id = m.worker_id
  cross join lateral unnest(s.pipeline_stages) as t(id)
  where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
    and s.pipeline_stages is not null;
$$;

revoke execute on function public.scope_contact_spaces(), public.scope_contact_tables(),
  public.scope_table_spaces(), public.scope_reachable_tables(), public.scope_stage_spaces(),
  public.scope_stages() from public, anon;
grant execute on function public.scope_contact_spaces(), public.scope_contact_tables(),
  public.scope_table_spaces(), public.scope_reachable_tables(), public.scope_stage_spaces(),
  public.scope_stages() to authenticated, service_role;

-- Whether the signed-in account sees this deal of a company (the pipeline
-- right, all or their own, and the stages they see). Internal.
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
    ),
    false
  );
$$;
revoke execute on function public.scope_deal_visible(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.scope_deal_visible(uuid, uuid, uuid, uuid) to authenticated, service_role;

-- A contact of a company where the account sees only some tables: in one of
-- them, on a deal the account sees, or just made by the account (before the
-- database places it in a table, so the insert can return it).
create or replace function public.contact_in_scope(_contact uuid, _created_by uuid, _tables uuid[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from public.contact_table_entries e
      where e.contact_id = _contact and e.table_id = any (coalesce(_tables, '{}'::uuid[]))
    )
    or (
      _created_by is not null
      and _created_by = auth.uid()
      and not exists (select 1 from public.contact_table_entries e where e.contact_id = _contact)
    )
    or exists (
      select 1 from public.deal_contacts dc
      join public.deals d on d.id = dc.deal_id
      where dc.contact_id = _contact
        and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
    );
$$;
revoke execute on function public.contact_in_scope(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.contact_in_scope(uuid, uuid, uuid[]) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. The scope on top of the section policies (restrictive: both must pass)
-- -----------------------------------------------------------------------------

-- Contacts: seen, changed and deleted only within the scope.
drop policy if exists contacts_scope_tables_select on public.contacts;
create policy contacts_scope_tables_select on public.contacts
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_contact_spaces())::uuid[]))
    or public.contact_in_scope(id, created_by, (select public.scope_contact_tables()))
  );
drop policy if exists contacts_scope_tables_update on public.contacts;
create policy contacts_scope_tables_update on public.contacts
  as restrictive for update to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_contact_spaces())::uuid[]))
    or public.contact_in_scope(id, created_by, (select public.scope_contact_tables()))
  );
drop policy if exists contacts_scope_tables_delete on public.contacts;
create policy contacts_scope_tables_delete on public.contacts
  as restrictive for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_contact_spaces())::uuid[]))
    or public.contact_in_scope(id, created_by, (select public.scope_contact_tables()))
  );

-- A contact's place: only in the tables they see.
drop policy if exists contact_table_entries_scope_select on public.contact_table_entries;
create policy contact_table_entries_scope_select on public.contact_table_entries
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_contact_spaces())::uuid[]))
    or table_id = any ((select public.scope_contact_tables())::uuid[])
  );

-- The history of a contact goes with the contact.
drop policy if exists contact_activities_scope_select on public.contact_activities;
create policy contact_activities_scope_select on public.contact_activities
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_contact_spaces())::uuid[]))
    or public.contact_in_scope(contact_id, null, (select public.scope_contact_tables()))
  );
drop policy if exists contact_table_moves_scope_select on public.contact_table_moves;
create policy contact_table_moves_scope_select on public.contact_table_moves
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_contact_spaces())::uuid[]))
    or public.contact_in_scope(contact_id, null, (select public.scope_contact_tables()))
  );

-- The tables and their fields: those seen and those to move into.
drop policy if exists contact_tables_scope_select on public.contact_tables;
create policy contact_tables_scope_select on public.contact_tables
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_table_spaces())::uuid[]))
    or id = any ((select public.scope_reachable_tables())::uuid[])
  );
drop policy if exists contact_table_fields_scope_select on public.contact_table_fields;
create policy contact_table_fields_scope_select on public.contact_table_fields
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_table_spaces())::uuid[]))
    or table_id = any ((select public.scope_reachable_tables())::uuid[])
  );

-- Deals: only in the stages they see (a deal cannot be moved out of sight either).
drop policy if exists deals_scope_stages_select on public.deals;
create policy deals_scope_stages_select on public.deals
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_stage_spaces())::uuid[]))
    or stage_id = any ((select public.scope_stages())::uuid[])
  );
drop policy if exists deals_scope_stages_update on public.deals;
create policy deals_scope_stages_update on public.deals
  as restrictive for update to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_stage_spaces())::uuid[]))
    or stage_id = any ((select public.scope_stages())::uuid[])
  )
  with check (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_stage_spaces())::uuid[]))
    or stage_id = any ((select public.scope_stages())::uuid[])
  );
drop policy if exists deals_scope_stages_delete on public.deals;
create policy deals_scope_stages_delete on public.deals
  as restrictive for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_stage_spaces())::uuid[]))
    or stage_id = any ((select public.scope_stages())::uuid[])
  );

-- Moves (move_contact() and anything else changing a contact's table on the
-- worker's behalf): only a contact they see, only into a table they may move
-- into. The database's own moves (a won deal puts the contact into Clients)
-- come from another trigger and pass.
create or replace function public.contact_table_entries_scope_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _contact_tables uuid[];
  _move_tables uuid[];
  _found boolean := false;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null or auth.uid() = new.user_id then
    return new;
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
$$;
revoke execute on function public.contact_table_entries_scope_guard() from public, anon, authenticated;

create trigger contact_table_entries_scope_guard
  before update on public.contact_table_entries
  for each row execute function public.contact_table_entries_scope_guard();

-- -----------------------------------------------------------------------------
-- 4. Sales tasks reached through a deal or contact follow the scope
-- -----------------------------------------------------------------------------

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
        )
      )
    ),
    false
  );
$$;

-- -----------------------------------------------------------------------------
-- 5. Asking for a section and granting it with one click
-- -----------------------------------------------------------------------------

alter table public.account_notifications
  add column section text check (
    section is null
    or section in (
      'milestones', 'contacts', 'pipeline', 'tasks', 'cold_calling', 'calendar',
      'scheduler', 'finance', 'invoices', 'company'
    )
  );

alter table public.account_notifications drop constraint account_notifications_kind_check;
alter table public.account_notifications add constraint account_notifications_kind_check
  check (kind in (
    'invite_accepted', 'invite_declined', 'worker_left', 'invite_requested',
    'note_shared', 'notes_transferred',
    'calendar_shared', 'calendar_share_requested', 'calendar_share_approved',
    'calendar_share_declined', 'calendar_invite', 'booking_scheduled',
    'access_requested', 'access_granted'
  ));

-- A worker asks the owner of the active space for a section they do not
-- have. Once a day per section; false when they have it already or asked
-- today. Errors: not_signed_in, access_request_target.
create or replace function public.section_access_request(_section text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _space uuid := public.current_workspace_id();
  _worker uuid;
begin
  if _uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if _space is null or _space = _uid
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
$$;
revoke execute on function public.section_access_request(text) from public, anon;
grant execute on function public.section_access_request(text) to authenticated;

-- The owner opens a whole section to their worker ("all": every right of
-- the catalog, no narrower scope) and the worker hears it in the bell.
-- Errors: not_signed_in, access_request_target.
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
    pipeline_stages = case when _section = 'pipeline' then null else s.pipeline_stages end
  where s.worker_id = _worker;

  -- The request is answered: it reads as done in the owner's bell.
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
-- 6. The menu the owner sets as a worker's default
-- -----------------------------------------------------------------------------

create table public.worker_nav_defaults (
  worker_id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (worker_id, owner_id) references public.workers (id, owner_id) on delete cascade,
  constraint worker_nav_defaults_prefs_valid check (public.valid_nav_prefs(prefs))
);
comment on table public.worker_nav_defaults is
  'The menu the owner set as a worker''s default (32.1), shaped as user_settings.nav_prefs. The worker''s own menu wins once they change it.';
create index worker_nav_defaults_owner_idx on public.worker_nav_defaults (owner_id);

create trigger set_updated_at before update on public.worker_nav_defaults
  for each row execute function public.set_updated_at();

alter table public.worker_nav_defaults enable row level security;
create policy worker_nav_defaults_owner_all on public.worker_nav_defaults
  for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy worker_nav_defaults_worker_select on public.worker_nav_defaults
  for select to authenticated
  using (worker_id in (select public.my_worker_ids()));
revoke all on public.worker_nav_defaults from anon;

-- -----------------------------------------------------------------------------
-- 7. The events of 32.1
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('worker_section_mode_set', 'workers', true),
  ('worker_scope_saved', 'workers', true),
  ('worker_preview_started', 'workers', true),
  ('worker_preview_ended', 'workers', true),
  ('section_access_requested', 'workers', true),
  ('section_access_approved', 'workers', true),
  ('worker_nav_default_saved', 'workers', true)
on conflict (event) do nothing;

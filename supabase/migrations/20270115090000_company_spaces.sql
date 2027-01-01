-- =============================================================================
-- 38.1: more own companies under one account (step 4 of docs/vic-firem.md)
--
-- Path B: an added company is a technical account (auth.users row the server
-- makes through the admin API; it can not sign in) that serves as the key of
-- every shared row, and the person who made it is its owner through a
-- membership with role 'owner' (user_id <> space_id). Nothing existing
-- changes:
--   * owned_spaces() / is_space_owner() keep the account's own space and add
--     the companies the account owns through a membership. Today no such
--     membership exists (memberships_role_shape allowed none), so every
--     existing account gets exactly the answers it got before
--     (owner-equivalence.test.ts checks every policy and function again).
--   * A company created here rides on the plan and the trial of the person
--     who made it (Ondřej, 2027-01-01: free for now, no plan and no trial of
--     its own): current_plan() and workspace_read_only() ask the payer.
--   * The AI cap counts per person across their companies: the spend and the
--     answers of a space are those of all companies of the same payer.
--   * XP, badges, streaks, the game mode, notes and Grady's conversations
--     stay with the person (they always were by auth.uid()).
--   * At most owned_spaces_cap() own companies per account (10, set in the
--     administration, app_settings.owned_spaces_cap).
--   * Archived companies (30 days to bring back, nothing deleted) drop out
--     of owned_spaces(), the switcher and the active space, and turn read
--     only for their workers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The companies made with "Add a company"
-- -----------------------------------------------------------------------------

create table public.spaces (
  -- The technical owner: the key of the company's rows.
  id uuid primary key references auth.users (id) on delete cascade,
  -- Who made it (and pays for it). Restrict: deleting the account deletes
  -- its companies first (delete-account.ts), never leaves them behind.
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint spaces_not_personal check (id <> created_by)
);

create index spaces_created_by_idx on public.spaces (created_by, created_at);

alter table public.spaces enable row level security;

revoke all on table public.spaces from anon;
revoke insert, update, delete on table public.spaces from authenticated;
grant select on table public.spaces to authenticated;
grant all on table public.spaces to service_role;

-- -----------------------------------------------------------------------------
-- 2. Helpers: archived, who pays, the companies of one payer
-- -----------------------------------------------------------------------------

create or replace function public.space_archived(_space uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.spaces s where s.id = _space and s.archived_at is not null);
$$;
revoke execute on function public.space_archived(uuid) from public, anon, authenticated;
grant execute on function public.space_archived(uuid) to service_role;

-- The account whose plan, trial and AI cap a space uses: the person who made
-- an added company, else the space itself (every space before 38.1).
create or replace function public.space_payer(_space uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.created_by from public.spaces s where s.id = _space), _space);
$$;
revoke execute on function public.space_payer(uuid) from public, anon, authenticated;
grant execute on function public.space_payer(uuid) to service_role;

-- Every space one payer pays for: its own and the companies it made.
create or replace function public.payer_spaces(_payer uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(
    select _payer
    union all
    select s.id from public.spaces s where s.created_by = _payer
  );
$$;
revoke execute on function public.payer_spaces(uuid) from public, anon, authenticated;
grant execute on function public.payer_spaces(uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 3. Ownership through the membership "owner"
-- -----------------------------------------------------------------------------

-- The own account first (also an account made only for the administration,
-- which has no membership), then the companies it owns, oldest first.
create or replace function public.owned_spaces()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then '{}'::uuid[] else array(
    select x.id from (
      select auth.uid() as id, 0 as rank, null::timestamptz as at
      union all
      select m.space_id, 1, s.created_at
      from public.memberships m
      join public.spaces s on s.id = m.space_id and s.archived_at is null
      where m.user_id = auth.uid()
        and m.space_id <> auth.uid()
        and m.role = 'owner'
        and m.status = 'active'
    ) x
    order by x.rank, x.at, x.id
  ) end
$$;
comment on function public.owned_spaces() is
  'Vlastní účet a firmy, které účet vlastní přes členství owner (38.1), bez archivovaných.';

-- Null in, null out, as before (_space = auth.uid()).
create or replace function public.is_space_owner(_space uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _space = auth.uid() or exists (
    select 1
    from public.memberships m
    join public.spaces s on s.id = m.space_id and s.archived_at is null
    where m.user_id = auth.uid()
      and m.space_id = _space
      and m.role = 'owner'
      and m.status = 'active'
  )
$$;
comment on function public.is_space_owner(uuid) is
  'Vlastní účet, nebo firma, kterou účet vlastní přes členství owner (38.1), bez archivovaných.';

create policy spaces_select_own on public.spaces
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or id = any ((select public.owned_spaces())::uuid[])
  );

-- An owner membership of another account only for a company of the table
-- above; an owner never turns into a worker of their own company.
alter table public.memberships drop constraint memberships_role_shape;
alter table public.memberships add constraint memberships_role_shape check (
  (role = 'owner' and worker_id is null)
  or (role = 'worker' and user_id <> space_id and worker_id is not null)
);

create or replace function public.memberships_owner_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'owner' and new.user_id <> new.space_id
     and not exists (select 1 from public.spaces s where s.id = new.space_id) then
    raise exception 'owner_space' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner' then
    raise exception 'space_owner' using errcode = 'P0001',
      hint = 'The owner of a company is never its worker.';
  end if;
  return new;
end;
$$;
revoke execute on function public.memberships_owner_guard() from public, anon, authenticated;

create trigger memberships_owner_guard
  before insert or update on public.memberships
  for each row execute function public.memberships_owner_guard();

-- -----------------------------------------------------------------------------
-- 4. The active space and the switcher leave archived companies out
--    (bodies as in 20261108150000_spaces.sql / 20270113090000_owner_functions_1.sql)
-- -----------------------------------------------------------------------------

create or replace function public.current_workspace_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _requested uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  _requested := public.requested_space();
  if _requested is not null and public.is_space_member(_requested)
     and not public.space_archived(_requested) then
    return _requested;
  end if;
  return public.default_space_id();
end;
$$;

create or replace function public.default_space_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select m.space_id from public.memberships m
      where m.user_id = auth.uid() and m.role = 'worker' and m.status = 'active'
        and not public.space_archived(m.space_id)
      order by m.joined_at nulls last, m.created_at, m.space_id
      limit 1
    ),
    (public.owned_spaces())[1]
  );
$$;

create or replace function public.my_spaces()
returns table (
  space_id uuid,
  role text,
  worker_id uuid,
  company_name text,
  logo_url text,
  owner_name text
)
language sql
stable
security definer
set search_path = ''
as $$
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
      and not public.space_archived(m.space_id)
  ) s
  order by s.rank, lower(coalesce(s.company_name, s.owner_name, '')), s.space_id
  limit 50;
$$;

-- The owner of an added company belongs to it like the owner of their own
-- space (task assignees, deal people, the guards that ask this).
create or replace function public.is_workspace_member(_owner uuid, _user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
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
      or exists (
        select 1
        from public.memberships m
        join public.spaces s on s.id = m.space_id and s.archived_at is null
        where m.space_id = _owner and m.user_id = _user and m.role = 'owner' and m.status = 'active'
      )
    ),
    false
  );
$$;

-- -----------------------------------------------------------------------------
-- 5. Plan, trial and read-only mode of an added company: the payer's
-- -----------------------------------------------------------------------------

create or replace function public.current_plan(_user_id uuid)
returns table (
  plan_key text,
  status text,
  trial_ends_at timestamptz,
  read_only boolean,
  daily_generation_limit integer,
  monthly_generation_limit integer,
  ai_calls_limit integer,
  file_uploads_limit integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _sub public.subscriptions%rowtype;
  _plan public.plans%rowtype;
  _catalog jsonb;
  _expired boolean;
  _read_only boolean;
  _payer uuid;
begin
  if auth.uid() is not null
     and public.is_space_owner(_user_id) is not true
     and _user_id is distinct from public.current_workspace_id() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- An added company rides on the plan of the person who made it (38.1).
  _payer := public.space_payer(_user_id);
  select * into _sub from public.subscriptions s where s.user_id = _payer;
  if found then
    select * into _plan from public.plans p where p.key = _sub.plan_key;
  end if;
  if _plan.key is null then
    select * into _plan from public.plans p where p.is_default limit 1;
  end if;
  _catalog := public.published_plan(_plan.key) -> 'limits';

  _expired := public.subscription_expired(
    _sub.status, _sub.trial_ends_at, _sub.current_period_end, coalesce(_sub.cancel_at_period_end, false));
  _read_only := _expired or public.workspace_over_limit(_payer) or public.space_archived(_user_id);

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
$$;

create or replace function public.workspace_read_only(_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.space_archived(_owner) or exists (
    select 1 from public.subscriptions s
    where s.user_id = public.space_payer(_owner)
      and public.subscription_expired(s.status, s.trial_ends_at, s.current_period_end, s.cancel_at_period_end)
  ) or public.workspace_over_limit(public.space_payer(_owner));
$$;

-- -----------------------------------------------------------------------------
-- 6. The AI cap per person across their companies (bodies as in
--    20261109090000 / 20261219090000, the space widened to its payer's)
-- -----------------------------------------------------------------------------

create or replace function public.jarvis_space_month_spend(_space_id uuid, _since timestamptz)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(u.cost_usd), 0)
  from public.ai_usage u
  where coalesce(u.space_id, u.user_id) = any (public.payer_spaces(public.space_payer(_space_id)))
    and u.created_at >= _since;
$$;

create or replace function public.jarvis_space_calls(_user_id uuid, _space_id uuid, _since timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select count(*)
  from public.ai_usage u
  where u.user_id = _user_id
    and coalesce(u.space_id, u.user_id) = any (public.payer_spaces(public.space_payer(_space_id)))
    and u.success
    and u.purpose not in ('chat_route', 'model_compare', 'compare_judge', 'summary')
    and u.created_at >= _since;
$$;

-- -----------------------------------------------------------------------------
-- 7. The technical owners are not people: out of every metric and the list
--    of users in the administration (body as in 20261008120000_metrics.sql)
-- -----------------------------------------------------------------------------

create or replace function public.metric_users(
  _tz text default 'Europe/Prague',
  _include_internal boolean default false,
  _segment jsonb default '{}'
)
returns uuid[]
language plpgsql
stable
set search_path = ''
as $$
declare
  _seg jsonb := public.metric_segment_key(_segment, false);
  _ids uuid[];
begin
  perform public.metric_check_segment(_segment);
  select coalesce(array_agg(d.user_id), '{}')
  into _ids
  from public.metric_user_dims(_tz) d
  where (_include_internal or not d.is_internal)
    and not exists (select 1 from public.spaces sp where sp.id = d.user_id)
    and (_seg ->> 'plan' is null or d.plan = _seg ->> 'plan')
    and (_seg ->> 'mode' is null or d.mode = _seg ->> 'mode')
    and (_seg ->> 'industry' is null or d.industry = _seg ->> 'industry')
    and (_seg ->> 'locale' is null or d.locale = _seg ->> 'locale')
    and (_seg ->> 'country' is null or d.country = _seg ->> 'country')
    and (_seg ->> 'role' is null or d.role = _seg ->> 'role')
    and (_seg ->> 'signup_week' is null or d.signup_week::text = _seg ->> 'signup_week');
  return _ids;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. How many own companies an account may have (abuse guard, not a price)
-- -----------------------------------------------------------------------------

create or replace function public.valid_owned_spaces_cap(_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(_value) = 'object'
    and jsonb_typeof(_value -> 'max') = 'number'
    and (_value ->> 'max') ~ '^\d+$'
    and (_value ->> 'max')::integer between 1 and 100
    and coalesce((select bool_and(k = 'max') from jsonb_object_keys(_value) as k), false);
$$;
alter table public.app_settings
  add constraint app_settings_owned_spaces_cap_valid
  check (key <> 'owned_spaces_cap' or public.valid_owned_spaces_cap(value));

-- Own companies per account, the own space included (10 without a row).
create or replace function public.owned_spaces_cap()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (s.value ->> 'max')::integer from public.app_settings s where s.key = 'owned_spaces_cap'),
    10
  );
$$;
revoke execute on function public.owned_spaces_cap() from public, anon;
grant execute on function public.owned_spaces_cap() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 9. Adding, naming, archiving and bringing back a company
-- -----------------------------------------------------------------------------

-- How many own companies the signed-in account has (its own space included)
-- and may have. No row for an account without an own space (made only for
-- the administration) or for a company's technical owner.
create or replace function public.space_can_create()
returns table (owned integer, cap integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (1 + (select count(*) from public.spaces s where s.created_by = auth.uid()))::integer,
    public.owned_spaces_cap()
  where auth.uid() is not null
    and exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.space_id = auth.uid() and m.role = 'owner' and m.status = 'active'
    )
    and not exists (select 1 from public.spaces s where s.id = auth.uid());
$$;
revoke execute on function public.space_can_create() from public, anon;
grant execute on function public.space_can_create() to authenticated, service_role;

-- The second half of "Add a company", run by the server (service role) right
-- after it made the technical owner through the admin API; the person comes
-- from the session there. Checks everything again under a lock per person,
-- so two clicks never make two companies past the cap. The sign-up trigger
-- already gave the technical owner its pipeline stages and contact tables in
-- the company's language; here it gets the name, the settings of the
-- company, and loses the trial and the role every new account gets (the
-- company rides on the person's plan).
create or replace function public.space_create_finish(
  _space uuid,
  _person uuid,
  _name text,
  _industry text,
  _currency text,
  _locale text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _clean text := btrim(coalesce(_name, ''));
  _email text;
  _made timestamptz;
  _count integer;
  _person_profile public.profiles%rowtype;
  _person_settings public.user_settings%rowtype;
begin
  if _space is null or _person is null or _space = _person then
    raise exception 'invalid_space' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('space_create:' || _person::text));

  if char_length(_clean) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if _locale is null or _locale not in ('cs', 'en') then
    raise exception 'invalid_locale' using errcode = '22023';
  end if;
  if _currency is null or _currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_currency' using errcode = '22023';
  end if;
  if _industry is not null and char_length(_industry) > 40 then
    raise exception 'invalid_industry' using errcode = '22023';
  end if;

  -- The person: an account with its own space, not a company itself.
  if not exists (
    select 1 from public.memberships m
    where m.user_id = _person and m.space_id = _person and m.role = 'owner' and m.status = 'active'
  ) or exists (select 1 from public.spaces s where s.id = _person) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- The technical owner: made a moment ago for this, nobody else in it yet.
  select u.email, u.created_at into _email, _made from auth.users u where u.id = _space;
  if _email is null
     or _email not like 'space-%@spaces.gradus.local'
     or _made < now() - interval '10 minutes'
     or exists (select 1 from public.spaces s where s.id = _space)
     or exists (select 1 from public.memberships m where m.space_id = _space and m.user_id <> _space) then
    raise exception 'invalid_space' using errcode = '22023';
  end if;

  select count(*) into _count from public.spaces s where s.created_by = _person;
  if 1 + _count >= public.owned_spaces_cap() then
    raise exception 'space_limit' using errcode = 'P0001';
  end if;

  insert into public.spaces (id, created_by) values (_space, _person);
  insert into public.memberships (user_id, space_id, role, status, joined_at)
  values (_person, _space, 'owner', 'active', now());

  select * into _person_profile from public.profiles p where p.id = _person;
  select * into _person_settings from public.user_settings s where s.user_id = _person;

  -- Where the company shows the owner as a person (chat, assignees), it
  -- shows the person's name and photo as they were when it was made.
  update public.profiles
  set company_name = _clean,
      industry = _industry,
      display_name = _person_profile.display_name,
      avatar_url = _person_profile.avatar_url,
      onboarding_completed_at = now(),
      tour_completed_at = now(),
      is_internal = true
  where id = _space;

  update public.user_settings
  set locale = _locale,
      currency = _currency,
      timezone = coalesce(_person_settings.timezone, timezone),
      country_code = coalesce(_person_settings.country_code, country_code),
      date_format = coalesce(_person_settings.date_format, date_format),
      time_format = coalesce(_person_settings.time_format, time_format),
      number_format = coalesce(_person_settings.number_format, number_format),
      first_day_of_week = coalesce(_person_settings.first_day_of_week, first_day_of_week)
  where user_id = _space;

  -- No plan, no trial and no role of its own: the payer's plan counts.
  delete from public.subscriptions where user_id = _space;
  delete from public.user_roles where user_id = _space;
end;
$$;
revoke execute on function public.space_create_finish(uuid, uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.space_create_finish(uuid, uuid, text, text, text, text) to service_role;

-- Names a company the signed-in account owns (its own space or an added
-- one). The name is profiles.company_name of the space, the field the
-- switcher and the people invited read. Errors: not_found, invalid_name.
create or replace function public.space_rename(_space uuid, _name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  _clean text := btrim(coalesce(_name, ''));
begin
  if auth.uid() is null or _space is null or public.is_space_owner(_space) is not true then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if char_length(_clean) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  update public.profiles set company_name = _clean where id = _space;
  return _clean;
end;
$$;
revoke execute on function public.space_rename(uuid, text) from public, anon;
grant execute on function public.space_rename(uuid, text) to authenticated, service_role;

-- Archives an added company of the signed-in account: it leaves the switcher
-- and turns read only; nothing is deleted, space_restore() brings it back
-- for 30 days. The account's own space (it carries the plan, notes and
-- Grady) is never archived, so the last own company always stays.
-- Errors: not_found, space_personal.
create or replace function public.space_archive(_space uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  _at timestamptz;
begin
  if auth.uid() is null or _space is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if _space = auth.uid() then
    raise exception 'space_personal' using errcode = 'P0001';
  end if;
  update public.spaces s
  set archived_at = now()
  where s.id = _space
    and s.archived_at is null
    and exists (
      select 1 from public.memberships m
      where m.user_id = auth.uid() and m.space_id = s.id and m.role = 'owner' and m.status = 'active'
    )
  returning s.archived_at into _at;
  if _at is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return _at;
end;
$$;
revoke execute on function public.space_archive(uuid) from public, anon;
grant execute on function public.space_archive(uuid) to authenticated, service_role;

-- Brings an archived company back within 30 days of archiving.
-- Errors: not_found, restore_expired.
create or replace function public.space_restore(_space uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _archived timestamptz;
begin
  select s.archived_at into _archived
  from public.spaces s
  join public.memberships m
    on m.space_id = s.id and m.user_id = auth.uid() and m.role = 'owner' and m.status = 'active'
  where s.id = _space
  for update of s;
  if not found or auth.uid() is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if _archived is null then
    return;
  end if;
  if _archived < now() - interval '30 days' then
    raise exception 'restore_expired' using errcode = 'P0001';
  end if;
  update public.spaces set archived_at = null where id = _space;
end;
$$;
revoke execute on function public.space_restore(uuid) from public, anon;
grant execute on function public.space_restore(uuid) to authenticated, service_role;

-- The archived companies of the signed-in account with their names (the
-- profile of a technical owner is not readable otherwise).
create or replace function public.my_archived_spaces()
returns table (space_id uuid, company_name text, archived_at timestamptz, restorable boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, p.company_name, s.archived_at, s.archived_at >= now() - interval '30 days'
  from public.spaces s
  join public.memberships m
    on m.space_id = s.id and m.user_id = auth.uid() and m.role = 'owner' and m.status = 'active'
  left join public.profiles p on p.id = s.id
  where s.archived_at is not null
  order by s.archived_at desc
  limit 50;
$$;
revoke execute on function public.my_archived_spaces() from public, anon;
grant execute on function public.my_archived_spaces() to authenticated;

-- -----------------------------------------------------------------------------
-- 10. admin_set_app_setting knows owned_spaces_cap
--     (body as in 20261223090000_k32_chat_rewards_feedback_faq.sql)
-- -----------------------------------------------------------------------------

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
  elsif _key = 'owned_spaces_cap' then
    if _value is null or not public.valid_owned_spaces_cap(_value) then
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
-- 11. The plan catalog knows own companies (prepared, not shown yet):
--     included_spaces = own companies in the price (missing or null = no
--     limit), per_space = the monthly price of each further one (missing or
--     null = none). Body as in 20261220090000_contact_emails.sql.
-- -----------------------------------------------------------------------------

create or replace function public.plan_catalog_plan_ok(_p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when not public.plan_catalog_keys_ok(_p, array[
      'key', 'name', 'tagline', 'monthly', 'yearly', 'per_worker', 'included_workers', 'limits',
      'features', 'recommended', 'order', 'mcp', 'custom_themes', 'included_spaces', 'per_space']) then false
    when not public.plan_catalog_keys_ok(_p -> 'limits', array[
      'daily_contacts', 'monthly_contacts', 'ai_calls', 'ai_files', 'workers', 'storage_mb',
      'scheduler_types', 'email_lookups']) then false
    when jsonb_typeof(_p -> 'features') is distinct from 'array' then false
    when not public.plan_catalog_money_ok(_p -> 'monthly') then false
    when not public.plan_catalog_money_ok(_p -> 'yearly') then false
    else coalesce(
      _p ->> 'key' in ('solo', 'pro', 'team')
      and public.plan_catalog_text_ok(_p -> 'name', 1, 40)
      and public.plan_catalog_text_ok(_p -> 'tagline', 0, 80)
      and public.plan_catalog_same_currencies(_p -> 'monthly', _p -> 'yearly')
      and (select bool_and(coalesce(
             public.plan_catalog_number(_p -> 'yearly' -> c)
               <= 12 * public.plan_catalog_number(_p -> 'monthly' -> c), false))
           from jsonb_object_keys(_p -> 'monthly') as c)
      and (jsonb_typeof(_p -> 'per_worker') = 'null'
        or (public.plan_catalog_money_ok(_p -> 'per_worker')
          and public.plan_catalog_same_currencies(_p -> 'monthly', _p -> 'per_worker')))
      and (not (_p ? 'included_workers') or public.plan_catalog_count_ok(_p -> 'included_workers', false))
      and (not (_p ? 'included_spaces') or jsonb_typeof(_p -> 'included_spaces') = 'null'
        or (public.plan_catalog_count_ok(_p -> 'included_spaces', false)
          and public.plan_catalog_number(_p -> 'included_spaces') >= 1))
      and (not (_p ? 'per_space') or jsonb_typeof(_p -> 'per_space') = 'null'
        or (public.plan_catalog_money_ok(_p -> 'per_space')
          and public.plan_catalog_same_currencies(_p -> 'monthly', _p -> 'per_space')))
      and public.plan_catalog_count_ok(_p -> 'limits' -> 'daily_contacts', false)
      and public.plan_catalog_count_ok(_p -> 'limits' -> 'monthly_contacts', false)
      and public.plan_catalog_count_ok(_p -> 'limits' -> 'ai_calls', false)
      and public.plan_catalog_count_ok(_p -> 'limits' -> 'ai_files', false)
      and public.plan_catalog_count_ok(_p -> 'limits' -> 'workers', true)
      and public.plan_catalog_count_ok(_p -> 'limits' -> 'storage_mb', true)
      and (not (_p -> 'limits' ? 'scheduler_types')
        or public.plan_catalog_count_ok(_p -> 'limits' -> 'scheduler_types', true))
      and (not (_p -> 'limits' ? 'email_lookups')
        or public.plan_catalog_count_ok(_p -> 'limits' -> 'email_lookups', true))
      and (not (_p ? 'mcp') or jsonb_typeof(_p -> 'mcp') = 'boolean')
      and (not (_p ? 'custom_themes') or jsonb_typeof(_p -> 'custom_themes') = 'boolean')
      and jsonb_array_length(_p -> 'features') <= 12
      and (select coalesce(bool_and(public.plan_catalog_feature_ok(f)), true)
           from jsonb_array_elements(_p -> 'features') as f)
      and jsonb_typeof(_p -> 'recommended') = 'boolean'
      and public.plan_catalog_number(_p -> 'order') in (0, 1, 2),
      false)
  end;
$$;

-- -----------------------------------------------------------------------------
-- 12. Analytics catalog (mirrors src/lib/analytics/events.ts)
-- -----------------------------------------------------------------------------
insert into public.analytics_event_catalog (event, section, active) values
  ('space_created', 'account', false),
  ('space_renamed', 'account', false),
  ('space_archived', 'account', false),
  ('space_restored', 'account', false)
on conflict (event) do nothing;


-- -----------------------------------------------------------------------------
-- 13. What a plan allows in a space asks its payer (38.1): connected apps,
--     scheduler event types, e-mail lookups and add-ons of an added company
--     are those of the person's plan. Bodies as before, the space widened to
--     space_payer() (the space itself for every space before 38.1).
-- -----------------------------------------------------------------------------

create or replace function public.plan_allows_mcp(_space uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _key text;
  _plan jsonb;
begin
  select s.plan_key into _key from public.subscriptions s where s.user_id = public.space_payer(_space);
  if _key is null then
    return true;
  end if;
  _plan := public.published_plan(_key);
  if _plan is null or not (_plan ? 'mcp') then
    return true;
  end if;
  return coalesce((_plan ->> 'mcp')::boolean, true);
end;
$$;

create or replace function public.scheduler_types_limit_of(_space uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _key text;
  _limits jsonb;
begin
  select s.plan_key into _key from public.subscriptions s where s.user_id = public.space_payer(_space);
  if _key is null then
    select p.key into _key from public.plans p where p.is_default limit 1;
  end if;
  _limits := public.published_plan(_key) -> 'limits';
  if _limits is not null and _limits ? 'scheduler_types' then
    return case when jsonb_typeof(_limits -> 'scheduler_types') = 'number'
      then (_limits ->> 'scheduler_types')::integer end;
  end if;
  return (select p.scheduler_types_limit from public.plans p where p.key = _key);
end;
$$;

create or replace function public.contact_email_lookups_limit_of(_space uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _key text;
  _limits jsonb;
begin
  select s.plan_key into _key from public.subscriptions s where s.user_id = public.space_payer(_space);
  if _key is null then
    select p.key into _key from public.plans p where p.is_default limit 1;
  end if;
  _limits := public.published_plan(_key) -> 'limits';
  if _limits is not null and _limits ? 'email_lookups' then
    return case when jsonb_typeof(_limits -> 'email_lookups') = 'number'
      then (_limits ->> 'email_lookups')::integer end;
  end if;
  return (select p.email_lookups_limit from public.plans p where p.key = _key);
end;
$$;

create or replace function public.account_has_add_on(_user_id uuid, _key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select _key = any (s.add_ons)
      and not public.subscription_expired(s.status, s.trial_ends_at, s.current_period_end, s.cancel_at_period_end)
    from public.subscriptions s
    where s.user_id = public.space_payer(_user_id)
  ), false);
$$;

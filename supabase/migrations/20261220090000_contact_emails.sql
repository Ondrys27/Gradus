-- =============================================================================
-- 31.3 E-mails of generated contacts, found on the company's own website
--
--   * contacts: where the e-mail came from (email_source = 'web', the page,
--     how sure) and further addresses (email_extra). Only the server says an
--     address came from the web: a client write never sets the provenance and
--     changing the address by hand drops it (contacts_email_source_guard).
--   * contact_email_lookups: the queue. Members who see the contacts read it
--     (progress "12 of 40"); only contact_email_lookups_enqueue() adds to it
--     (right to edit contacts or to call, or to generate for a generation),
--     only the server works it off (contact_email_lookups_claim, admin client).
--   * contact_email_hosts: when a website may be asked again (one request a
--     second per domain across every running function); server only.
--   * The plan catalog's optional limit `email_lookups` (a month, per
--     company; missing or null = no limit) and plans.email_lookups_limit for
--     beta and other plans outside the catalog.
--   * user_settings.generate_find_emails: the switch "Look for e-mails too"
--     of the generation (default on).
--   * contact_list: the provenance for the "from the web" label.
--   * analytics_event_catalog: the events of the lookup.
-- Additive only: new columns with defaults or null, new tables and functions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Contacts: provenance of the e-mail and further addresses
-- -----------------------------------------------------------------------------

alter table public.contacts
  add column if not exists email_source text
    check (email_source is null or email_source = 'web'),
  add column if not exists email_source_url text
    check (email_source_url is null
      or (char_length(email_source_url) <= 2000 and email_source_url ~* '^https?://')),
  add column if not exists email_confidence text
    check (email_confidence is null or email_confidence in ('high', 'medium', 'low')),
  add column if not exists email_extra text[] not null default '{}'
    check (cardinality(email_extra) <= 10
      and char_length(array_to_string(email_extra, ',')) <= 2600);

-- Only the server records that an address was found on the web; a client keeps
-- what is there, and an address changed by hand is the user's, not the web's.
create or replace function public.contacts_email_source_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_client_request() then
    return new;
  end if;
  if tg_op = 'INSERT'
    or new.email is distinct from old.email then
    new.email_source := null;
    new.email_source_url := null;
    new.email_confidence := null;
  else
    new.email_source := old.email_source;
    new.email_source_url := old.email_source_url;
    new.email_confidence := old.email_confidence;
  end if;
  return new;
end;
$$;
revoke execute on function public.contacts_email_source_guard() from public, anon, authenticated;
drop trigger if exists contacts_email_source_guard on public.contacts;
create trigger contacts_email_source_guard
  before insert or update on public.contacts
  for each row execute function public.contacts_email_source_guard();

-- The list shows the "from the web" label; columns appended at the end.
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
  c.email_source
from public.contacts c
left join public.contact_table_entries e
  on e.contact_id = c.id and e.user_id = c.user_id;

-- -----------------------------------------------------------------------------
-- 2. The switch of the generation
-- -----------------------------------------------------------------------------

alter table public.user_settings
  add column if not exists generate_find_emails boolean not null default true;

-- -----------------------------------------------------------------------------
-- 3. The plan: optional monthly limit `email_lookups`
-- -----------------------------------------------------------------------------

alter table public.plans
  add column if not exists email_lookups_limit integer
    check (email_lookups_limit is null or email_lookups_limit >= 0);

-- Body as in 20261213090000_appearance_schedule_custom_themes.sql, plus the
-- optional limit `email_lookups` (missing or null = no limit).
create or replace function public.plan_catalog_plan_ok(_p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when not public.plan_catalog_keys_ok(_p, array[
      'key', 'name', 'tagline', 'monthly', 'yearly', 'per_worker', 'included_workers', 'limits',
      'features', 'recommended', 'order', 'mcp', 'custom_themes']) then false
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

-- How many lookups a company may start in a calendar month: the owner's plan
-- in the published catalog, else (beta, older versions) the plans table.
-- Null = no limit.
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
  select s.plan_key into _key from public.subscriptions s where s.user_id = _space;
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
revoke execute on function public.contact_email_lookups_limit_of(uuid) from public, anon, authenticated;
grant execute on function public.contact_email_lookups_limit_of(uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 4. The queue
-- -----------------------------------------------------------------------------

create table if not exists public.contact_email_lookups (
  id uuid primary key default gen_random_uuid(),
  -- The space (the contact's), as in every shared table.
  user_id uuid not null references auth.users (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  -- One press of a button (or one generation): the progress counts a batch.
  batch_id uuid not null,
  origin text not null check (origin in ('generate', 'manual', 'bulk')),
  requested_by uuid references auth.users (id) on delete set null,
  website text not null check (char_length(website) between 1 and 2000),
  -- The website's host without www., for one request a second per domain.
  host text not null check (char_length(host) between 1 and 253),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'found', 'none', 'failed', 'skipped')),
  -- Why none / failed / skipped, as a key (robots, blocked, timeout, http…).
  reason text check (reason is null or reason ~ '^[a-z_]{1,40}$'),
  found integer not null default 0 check (found between 0 and 10),
  attempts integer not null default 0 check (attempts between 0 and 10),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create unique index if not exists contact_email_lookups_active_idx
  on public.contact_email_lookups (contact_id) where status in ('queued', 'running');
create index if not exists contact_email_lookups_queue_idx
  on public.contact_email_lookups (status, host, created_at) where status in ('queued', 'running');
create index if not exists contact_email_lookups_space_idx
  on public.contact_email_lookups (user_id, created_at);
create index if not exists contact_email_lookups_batch_idx
  on public.contact_email_lookups (user_id, batch_id);

alter table public.contact_email_lookups enable row level security;
-- Only reading for the app; every write is the server's or the enqueue function's.
revoke all on public.contact_email_lookups from anon, authenticated;
grant select on public.contact_email_lookups to authenticated;

-- Read by whoever sees the contacts of the space (by the row's space).
drop policy if exists "contact_email_lookups_select" on public.contact_email_lookups;
create policy "contact_email_lookups_select" on public.contact_email_lookups
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or user_id = any ((select public.section_spaces('contacts', 'view'))::uuid[])
    or user_id = any ((select public.section_spaces('cold_calling', 'view'))::uuid[])
  );

drop trigger if exists contact_email_lookups_writable on public.contact_email_lookups;
create trigger contact_email_lookups_writable
  before insert or update or delete on public.contact_email_lookups
  for each row execute function public.enforce_workspace_writable('user_id');

create table if not exists public.contact_email_hosts (
  host text primary key check (char_length(host) between 1 and 253),
  next_at timestamptz not null default now()
);
alter table public.contact_email_hosts enable row level security;
revoke all on public.contact_email_hosts from anon, authenticated;

-- The host of a website as the queue keys it: lower case, no scheme, port,
-- path or leading www. Null when there is none.
create or replace function public.contact_email_host(_website text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    regexp_replace(
      lower(substring(btrim(coalesce(_website, '')) from '^(?:[a-zA-Z][a-zA-Z0-9+.-]*://)?([^/:?#@\s]+)')),
      '^www\.', ''),
    '');
$$;
revoke execute on function public.contact_email_host(text) from public, anon;
grant execute on function public.contact_email_host(text) to authenticated, service_role;

-- Queues the contacts of a space that have a website and no e-mail. Rights as
-- for changing a contact (or calling); a generation also with the right to
-- generate. Contacts already queued, without a website, with an e-mail,
-- samples and contacts of another space are skipped; over the plan's monthly
-- limit (the owner's month) the rest is left out. One batch per call.
create or replace function public.contact_email_lookups_enqueue(
  _space uuid,
  _contact_ids uuid[],
  _origin text
)
returns table (batch_id uuid, queued integer, skipped integer, limited integer)
language plpgsql
security definer
set search_path = ''
as $$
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
    _space = _me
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
$$;
revoke execute on function public.contact_email_lookups_enqueue(uuid, uuid[], text) from public, anon;
grant execute on function public.contact_email_lookups_enqueue(uuid, uuid[], text) to authenticated;

-- The progress of a space's batches that still have work or ended in the last
-- two minutes ("done: found 18 of 40"), read with the caller's rights (row
-- level security). Batches of the last 30 days only.
create or replace function public.contact_email_lookup_progress(_space uuid)
returns table (total integer, done integer, found integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with recent as (
    select l.batch_id, l.status, l.finished_at
    from public.contact_email_lookups l
    where l.user_id = _space and l.created_at > now() - interval '30 days'
  ),
  shown as (
    select r.batch_id
    from recent r
    group by r.batch_id
    having bool_or(r.status in ('queued', 'running'))
      or max(r.finished_at) > now() - interval '2 minutes'
  )
  select
    count(*)::integer,
    (count(*) filter (where r.status not in ('queued', 'running')))::integer,
    (count(*) filter (where r.status = 'found'))::integer
  from recent r
  where r.batch_id in (select s.batch_id from shown s);
$$;
revoke execute on function public.contact_email_lookup_progress(uuid) from public, anon;
grant execute on function public.contact_email_lookup_progress(uuid) to authenticated, service_role;

-- The server takes the next jobs: at most one per host and none of a host
-- that is being asked or must wait, oldest first. A job left running for
-- three minutes (its function died) goes back to the queue; after three
-- attempts it fails, so one bad domain never blocks the queue. Claims are
-- serialized so two functions never take the same host.
create or replace function public.contact_email_lookups_claim(
  _space uuid default null,
  _limit integer default 6
)
returns setof public.contact_email_lookups
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('contact_email_lookups_claim'));

  update public.contact_email_lookups l
  set status = case when l.attempts >= 3 then 'failed' else 'queued' end,
      reason = case when l.attempts >= 3 then 'stuck' else l.reason end,
      finished_at = case when l.attempts >= 3 then now() else null end
  where l.status = 'running'
    and l.started_at < now() - interval '3 minutes'
    and (_space is null or l.user_id = _space);

  return query
  with candidates as (
    select distinct on (l.host) l.id, l.created_at
    from public.contact_email_lookups l
    where l.status = 'queued'
      and (_space is null or l.user_id = _space)
      and not exists (
        select 1 from public.contact_email_lookups r
        where r.host = l.host and r.status = 'running'
      )
      and not exists (
        select 1 from public.contact_email_hosts h
        where h.host = l.host and h.next_at > now()
      )
    order by l.host, l.created_at
  ),
  picked as (
    select c.id from candidates c
    order by c.created_at
    limit greatest(least(coalesce(_limit, 1), 20), 1)
  )
  update public.contact_email_lookups l
  set status = 'running', started_at = now(), attempts = l.attempts + 1
  from picked
  where l.id = picked.id and l.status = 'queued'
  returning l.*;
end;
$$;
revoke execute on function public.contact_email_lookups_claim(uuid, integer) from public, anon, authenticated;
grant execute on function public.contact_email_lookups_claim(uuid, integer) to service_role;

-- -----------------------------------------------------------------------------
-- 5. Analytics: counts and keys only, never addresses, websites or names
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('contact_emails_requested', 'generation', true),
  ('contact_emails_processed', 'generation', false)
on conflict (event) do nothing;

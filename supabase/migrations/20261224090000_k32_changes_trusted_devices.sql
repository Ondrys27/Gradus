-- =============================================================================
-- Who changed what, who an error happened to, trusted devices (step 32.4)
--
--   1. deployments: every production deployment, written once when the new
--      version first starts (deployment_record, service role): the version,
--      the commit, the commits since the previous deployment (subject, author,
--      whether Claude Code wrote it, files), the files changed and the
--      migrations that came with it. The build reads the last sha from here.
--      admin_deployment_new_errors() counts the error groups first seen in a
--      version, admin_applied_migrations() says which migrations ran.
--   2. error_events.environment (production | preview | development | test),
--      .origin (user | internal | dev | anonymous | system) and .country.
--      The local dev server and the end-to-end tests write to the same
--      database: their errors are 'dev' now (any environment but production,
--      the tests' mock transport, an @gradus.local account), hidden by
--      default in the log and left out of the badge, the Errors widget and
--      the daily summary. error_event_record() takes the environment, a hint
--      ('system' for cron jobs and webhooks) and the country; the origin is
--      decided here (error_origin_of). admin_error_groups() filters by origin,
--      hides 'dev' unless asked, and returns the origins of a group, the
--      person it happened to most and the version it first happened in.
--      admin_error_group_people() lists everyone a group hit, with counts.
--      The old rows are marked by 20261224090100_error_origin_backfill.sql.
--   3. Trusted devices of the administration: off by default, switched on
--      only by the owner (admin_set_trusted_devices). With it on, the code
--      step may remember the browser for 7 days (admin_trusted_devices, only
--      the SHA-256 of a 32-byte token; the cookie holds the token). The next
--      sign-in there still asks for the password; the server then opens the
--      admin session (admin_trusted_session_open) for that aal1 session, and
--      admin_session_touch() accepts it as long as the switch is on and the
--      device is neither revoked nor expired ('factor' = 'trusted'). The
--      sensitive actions want the code anyway: the Administrators section
--      (admin_require_sole_owner), publishing or restoring the plan catalog
--      and partner payouts (triggers below, for any signed-in caller).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Deployments
-- ---------------------------------------------------------------------------

create table public.deployments (
  id uuid primary key default gen_random_uuid(),
  -- APP_VERSION: the short commit (src/lib/app-version.ts).
  version text not null unique check (version ~ '^[A-Za-z0-9._-]{1,40}$'),
  sha text not null check (sha ~ '^[0-9a-f]{7,40}$'),
  environment text not null check (environment in ('production', 'preview')),
  branch text check (char_length(branch) between 1 and 200),
  -- The previous deployment's commit the list of commits starts after.
  base_sha text check (base_sha ~ '^[0-9a-f]{7,40}$'),
  built_at timestamptz,
  deployed_at timestamptz not null default now(),
  -- [{ sha, subject, author, claude, files }], newest first.
  commits jsonb not null default '[]'::jsonb
    check (jsonb_typeof(commits) = 'array' and jsonb_array_length(commits) <= 200),
  files_changed integer not null default 0 check (files_changed between 0 and 1000000),
  -- Migration files added with this deployment (names without .sql).
  migrations text[] not null default '{}'
    check (cardinality(migrations) <= 200),
  -- The commit list is incomplete (the clone did not reach the previous deployment).
  truncated boolean not null default false,
  -- Only for a repository anyone can open: links to the commits.
  repo_url text check (repo_url ~ '^https://github\.com/[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$')
);
comment on table public.deployments is
  'Every production deployment with its commits and migrations (step 32.4). Written by the server when a version first starts; read only by the server.';
create index deployments_deployed_idx on public.deployments (deployed_at desc);
alter table public.deployments enable row level security;
-- No policies: the client can neither read nor write it.
revoke all on table public.deployments from anon, authenticated;

-- One deployment, once: a second start of the same version changes nothing.
create or replace function public.deployment_record(
  _version text,
  _sha text,
  _environment text,
  _branch text default null,
  _built_at timestamptz default null,
  _base_sha text default null,
  _commits jsonb default '[]'::jsonb,
  _files_changed integer default 0,
  _migrations text[] default '{}',
  _truncated boolean default false,
  _repo_url text default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  _id uuid;
begin
  insert into public.deployments (
    version, sha, environment, branch, built_at, base_sha, commits, files_changed,
    migrations, truncated, repo_url
  ) values (
    _version, lower(_sha), _environment, nullif(btrim(_branch), ''), _built_at,
    lower(nullif(btrim(_base_sha), '')), coalesce(_commits, '[]'::jsonb),
    greatest(coalesce(_files_changed, 0), 0), coalesce(_migrations, '{}'),
    coalesce(_truncated, false), _repo_url
  )
  on conflict (version) do nothing
  returning id into _id;
  return _id is not null;
end;
$$;
revoke all on function public.deployment_record(text, text, text, text, timestamptz, text, jsonb, integer, text[], boolean, text) from public, anon, authenticated;
grant execute on function public.deployment_record(text, text, text, text, timestamptz, text, jsonb, integer, text[], boolean, text) to service_role;

-- Which of the given migrations (file names without .sql) the database has
-- run; null for all of them when the history table is not there (tests).
create or replace function public.admin_applied_migrations(_names text[])
returns table (name text, applied boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then
    return query select n, null::boolean from unnest(coalesce(_names, '{}')) as n;
    return;
  end if;
  return query execute
    'select n, exists (select 1 from supabase_migrations.schema_migrations m
                        where m.version = split_part(n, ''_'', 1))
       from unnest($1) as n'
    using coalesce(_names, '{}');
end;
$$;
revoke all on function public.admin_applied_migrations(text[]) from public, anon, authenticated;
grant execute on function public.admin_applied_migrations(text[]) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Where an error came from
-- ---------------------------------------------------------------------------

alter table public.error_events
  add column environment text check (environment in ('production', 'preview', 'development', 'test')),
  add column origin text check (origin in ('user', 'internal', 'dev', 'anonymous', 'system')),
  -- The visitor's country (Vercel's header), for anonymous errors above all.
  add column country text check (country ~ '^[A-Z]{2}$');
create index error_events_origin_idx on public.error_events (origin, created_at desc);

-- Who an error happened to:
--   dev        not production, the tests' mock transport or an @gradus.local account
--   system     a cron job or a webhook (the server's hint)
--   anonymous  nobody signed in (the website, sign-up, a booking page)
--   internal   the owner, an administrator or an account marked internal
--   user       everyone else
create or replace function public.error_origin_of(
  _user_id uuid,
  _environment text,
  _transport text default 'resend',
  _hint text default null
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(_environment, 'production') <> 'production' or coalesce(_transport, 'resend') = 'mock' then
    return 'dev';
  end if;
  if _user_id is not null and exists (
    select 1 from auth.users u
    where u.id = _user_id and lower(coalesce(u.email, '')) like '%@gradus.local'
  ) then
    return 'dev';
  end if;
  if _hint = 'system' then
    return 'system';
  end if;
  if _user_id is null then
    return 'anonymous';
  end if;
  if public.has_role(_user_id, 'owner') or public.has_role(_user_id, 'admin')
     or coalesce((select p.is_internal from public.profiles p where p.id = _user_id), false) then
    return 'internal';
  end if;
  return 'user';
end;
$$;
revoke all on function public.error_origin_of(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.error_origin_of(uuid, text, text, text) to service_role;

-- As in step 16.2, with the environment, the origin and the country.
drop function if exists public.error_event_record(text, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, integer, integer);
create or replace function public.error_event_record(
  _code text,
  _fingerprint text,
  _source text,
  _page text,
  _message text,
  _action text default null,
  _stack text default null,
  _digest text default null,
  _user_id uuid default null,
  _browser text default null,
  _device text default null,
  _viewport text default null,
  _locale text default null,
  _app_version text default null,
  _ip_hash text default null,
  _transport text default 'resend',
  _limit_user integer default null,
  _limit_anonymous integer default null,
  _environment text default null,
  _origin_hint text default null,
  _country text default null
)
returns table (event_id uuid, outcome text)
language plpgsql
set search_path = ''
as $$
declare
  _recent integer;
  _id uuid;
  _alert text := 'pending';
  _env text := case
    when _environment in ('production', 'preview', 'development', 'test') then _environment
    else 'production'
  end;
begin
  if exists (select 1 from public.error_events e where e.code = _code) then
    return query select null::uuid, 'duplicate'::text;
    return;
  end if;

  if _limit_user is not null or _limit_anonymous is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('error_event:' || coalesce(_user_id::text, 'ip:' || coalesce(_ip_hash, '')), 0)
    );
    if _user_id is not null then
      select count(*) into _recent
      from public.error_events e
      where e.user_id = _user_id
        and e.source in ('boundary', 'onerror', 'unhandledrejection')
        and e.created_at > now() - interval '1 hour';
      if _recent >= coalesce(_limit_user, 2147483647) then
        return query select null::uuid, 'limited'::text;
        return;
      end if;
    else
      select count(*) into _recent
      from public.error_events e
      where e.user_id is null
        and e.ip_hash is not distinct from _ip_hash
        and e.source in ('boundary', 'onerror', 'unhandledrejection')
        and e.created_at > now() - interval '1 hour';
      if _recent >= coalesce(_limit_anonymous, 2147483647) then
        return query select null::uuid, 'limited'::text;
        return;
      end if;
    end if;
  end if;

  if _source = 'boundary' and _digest is not null and exists (
    select 1 from public.error_events e
    where e.digest = _digest
      and e.source in ('render', 'route', 'action', 'middleware')
      and e.created_at > now() - interval '10 minutes'
  ) then
    _alert := 'linked';
  end if;

  insert into public.error_events (
    code, fingerprint, source, page, action, message, stack, digest, user_id, browser,
    device, viewport, locale, app_version, ip_hash, transport, alert, environment, origin, country
  ) values (
    _code, _fingerprint, _source, _page, nullif(btrim(_action), ''), _message,
    nullif(btrim(_stack), ''), _digest, _user_id, _browser, _device, _viewport, _locale,
    _app_version, _ip_hash, coalesce(_transport, 'resend'), _alert, _env,
    public.error_origin_of(_user_id, _env, coalesce(_transport, 'resend'), _origin_hint),
    case when _country ~ '^[A-Z]{2}$' then _country end
  )
  on conflict (code) do nothing
  returning id into _id;

  return query select _id, (case when _id is null then 'duplicate' else 'created' end)::text;
end;
$$;
revoke all on function public.error_event_record(text, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, integer, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.error_event_record(text, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, integer, integer, text, text, text) to service_role;

-- The groups of the log (step 27.2) with the origin: development errors only
-- with _include_dev, one origin with _origin, the groups first seen in one
-- version with _first_version (whatever the period says, like a code). Each
-- group says its origins, the person it hit most and the version of its
-- first occurrence outside development.
drop function if exists public.admin_error_groups(date, date, text, text, text, integer, integer);
create or replace function public.admin_error_groups(
  _from date,
  _to date,
  _status text default null,
  _code text default null,
  _version text default null,
  _limit integer default 50,
  _offset integer default 0,
  _include_dev boolean default false,
  _origin text default null,
  _first_version text default null
)
returns table (
  fingerprint text,
  status text,
  returned_at timestamptz,
  last_code text,
  message text,
  page text,
  action text,
  source text,
  occurrences integer,
  users integer,
  first_at timestamptz,
  last_at timestamptz,
  last_version text,
  total integer,
  origins text[],
  top_user uuid,
  first_version text
)
language sql
stable
security definer
set search_path = ''
as $$
  with coded as (
    select distinct e.fingerprint
    from public.error_events e
    where _code is not null and e.code like _code || '%'
  ),
  firsts as (
    select f.fingerprint
    from (
      select distinct on (e.fingerprint) e.fingerprint, e.app_version
      from public.error_events e
      where _first_version is not null and e.origin is distinct from 'dev'
      order by e.fingerprint, e.created_at
    ) f
    where f.app_version = _first_version
  ),
  scoped as (
    select e.fingerprint, e.user_id, e.origin
    from public.error_events e
    where (
        (_code is null and _first_version is null
          and e.created_at >= (_from::timestamp at time zone public.metrics_timezone())
          and e.created_at < ((_to + 1)::timestamp at time zone public.metrics_timezone()))
        or (_code is not null and e.fingerprint in (select c.fingerprint from coded c))
        or (_code is null and _first_version is not null
          and e.fingerprint in (select f.fingerprint from firsts f))
      )
      and (_version is null or e.app_version = _version)
      -- A code is one error someone asked for: found whatever its origin.
      and (coalesce(_include_dev, false) or _code is not null or e.origin is distinct from 'dev')
      and (_origin is null or e.origin = _origin)
  ),
  grouped as (
    select s.fingerprint, count(*)::int as occurrences, count(distinct s.user_id)::int as users,
           array_agg(distinct coalesce(s.origin, 'user')) as origins,
           mode() within group (order by s.user_id) filter (where s.user_id is not null) as top_user
    from scoped s
    group by s.fingerprint
  ),
  stated as (
    select g.fingerprint, g.occurrences, g.users, g.origins, g.top_user,
           coalesce(eg.status, 'new') as status, eg.returned_at
    from grouped g
    left join public.error_groups eg on eg.fingerprint = g.fingerprint
    where _status is null or coalesce(eg.status, 'new') = _status
  )
  select
    s.fingerprint, s.status, s.returned_at,
    l.code, l.message, l.page, l.action, l.source,
    s.occurrences, s.users,
    f.first_at, l.created_at, l.app_version,
    (count(*) over ())::int,
    s.origins, s.top_user, fv.app_version
  from stated s
  cross join lateral (
    select e.code, e.message, e.page, e.action, e.source, e.created_at, e.app_version
    from public.error_events e
    where e.fingerprint = s.fingerprint
    order by e.created_at desc
    limit 1
  ) l
  cross join lateral (
    select min(e.created_at) as first_at from public.error_events e where e.fingerprint = s.fingerprint
  ) f
  left join lateral (
    select e.app_version
    from public.error_events e
    where e.fingerprint = s.fingerprint and e.origin is distinct from 'dev'
    order by e.created_at
    limit 1
  ) fv on true
  order by l.created_at desc, s.fingerprint
  limit least(greatest(coalesce(_limit, 50), 1), 200)
  offset greatest(coalesce(_offset, 0), 0);
$$;
revoke all on function public.admin_error_groups(date, date, text, text, text, integer, integer, boolean, text, text) from public, anon, authenticated;
grant execute on function public.admin_error_groups(date, date, text, text, text, integer, integer, boolean, text, text) to service_role;

-- Everyone one error group hit, with their occurrences (signed-in people),
-- and the anonymous visitors by country and device. Development errors only
-- with _include_dev.
create or replace function public.admin_error_group_people(
  _fingerprint text,
  _include_dev boolean default false
)
returns table (
  user_id uuid,
  origin text,
  country text,
  device text,
  occurrences integer,
  last_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.user_id,
         coalesce(e.origin, 'user'),
         case when e.user_id is null then e.country end,
         case when e.user_id is null then e.device end,
         count(*)::int,
         max(e.created_at)
  from public.error_events e
  where e.fingerprint = _fingerprint
    and (coalesce(_include_dev, false) or e.origin is distinct from 'dev')
  group by 1, 2, 3, 4
  order by count(*) desc, max(e.created_at) desc
  limit 200;
$$;
revoke all on function public.admin_error_group_people(text, boolean) from public, anon, authenticated;
grant execute on function public.admin_error_group_people(text, boolean) to service_role;

-- How many error groups each version brought: groups whose first occurrence
-- outside development happened in it.
create or replace function public.admin_deployment_new_errors(_versions text[])
returns table (version text, groups integer)
language sql
stable
security definer
set search_path = ''
as $$
  select f.app_version, count(*)::int
  from (
    select distinct on (e.fingerprint) e.fingerprint, e.app_version
    from public.error_events e
    where e.origin is distinct from 'dev'
    order by e.fingerprint, e.created_at
  ) f
  where f.app_version = any(coalesce(_versions, '{}'))
  group by f.app_version;
$$;
revoke all on function public.admin_deployment_new_errors(text[]) from public, anon, authenticated;
grant execute on function public.admin_deployment_new_errors(text[]) to service_role;

-- The badge without development errors (step 29.2 otherwise).
create or replace function public.admin_error_badge(_days integer default 30)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from (
    select distinct e.fingerprint
    from public.error_events e
    where e.created_at > now() - make_interval(days => greatest(1, least(coalesce(_days, 30), 400)))
      and e.origin is distinct from 'dev'
  ) f
  left join public.error_groups g on g.fingerprint = f.fingerprint
  where coalesce(g.status, 'new') = 'new';
$$;
revoke all on function public.admin_error_badge(integer) from public, anon, authenticated;
grant execute on function public.admin_error_badge(integer) to service_role;

-- The Errors widget without development errors (step 29.2 otherwise).
create or replace function public.admin_error_overview(_from date, _to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select
      (_from::timestamp at time zone public.metrics_timezone()) as starts,
      ((_to + 1)::timestamp at time zone public.metrics_timezone()) as ends,
      ((now() at time zone public.metrics_timezone())::date::timestamp
        at time zone public.metrics_timezone()) as today
  ),
  ranged as (
    select e.fingerprint, e.user_id, e.created_at, e.code, e.message, e.page
    from public.error_events e, bounds b
    where e.created_at >= b.starts and e.created_at < b.ends
      and e.origin is distinct from 'dev'
  ),
  grouped as (
    select
      r.fingerprint,
      count(*)::integer as n,
      count(distinct r.user_id)::integer as users,
      max(r.created_at) as last_at,
      (array_agg(r.code order by r.created_at desc))[1] as code,
      (array_agg(r.message order by r.created_at desc))[1] as message,
      (array_agg(r.page order by r.created_at desc))[1] as page,
      coalesce(g.status, 'new') as status,
      g.returned_at
    from ranged r
    left join public.error_groups g on g.fingerprint = r.fingerprint
    group by r.fingerprint, g.status, g.returned_at
  ),
  open_groups as (
    select * from grouped where status in ('new', 'in_progress')
  ),
  today_groups as (
    select distinct e.fingerprint
    from public.error_events e, bounds b
    where e.created_at >= b.today and e.origin is distinct from 'dev'
  ),
  fresh as (
    select t.fingerprint
    from today_groups t
    left join public.error_groups g on g.fingerprint = t.fingerprint
    cross join bounds b
    where coalesce(g.status, 'new') = 'new'
      and (
        g.returned_at >= b.today
        or not exists (
          select 1 from public.error_events o
          where o.fingerprint = t.fingerprint and o.created_at < b.today
            and o.origin is distinct from 'dev'
        )
      )
  )
  select jsonb_build_object(
    'new_today', (select count(*) from fresh),
    'open', (select count(*) from open_groups),
    'users', (
      select count(distinct r.user_id) from ranged r
      where r.user_id is not null and r.fingerprint in (select fingerprint from open_groups)
    ),
    'returned', (
      select count(*) from grouped gr, bounds b
      where gr.status = 'new' and gr.returned_at >= b.starts and gr.returned_at < b.ends
    ),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object(
        'fingerprint', t.fingerprint, 'code', t.code, 'message', t.message, 'page', t.page,
        'occurrences', t.n, 'users', t.users, 'status', t.status, 'returned', t.returned_at is not null,
        'last_at', t.last_at
      ) order by t.n desc, t.last_at desc)
      from (select * from open_groups order by n desc, last_at desc limit 3) t
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.admin_error_overview(date, date) from public, anon, authenticated;
grant execute on function public.admin_error_overview(date, date) to service_role;

-- The daily summary's facts without development errors (step 30.1 otherwise).
create or replace function public.admin_digest_facts(_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select (_day::timestamp at time zone public.metrics_timezone()) as starts,
           ((_day + 1)::timestamp at time zone public.metrics_timezone()) as ends
  ),
  day_events as (
    select e.fingerprint, e.code, e.message, e.created_at
    from public.error_events e, bounds b
    where e.created_at >= b.starts and e.created_at < b.ends and e.transport = 'resend'
      and e.origin is distinct from 'dev'
  ),
  grouped as (
    select d.fingerprint,
           count(*)::integer as n,
           (array_agg(d.code order by d.created_at desc))[1] as code,
           (array_agg(d.message order by d.created_at desc))[1] as message,
           coalesce(g.status, 'new') as status,
           g.returned_at
    from day_events d
    left join public.error_groups g on g.fingerprint = d.fingerprint
    group by d.fingerprint, g.status, g.returned_at
  ),
  fresh as (
    select gr.*
    from grouped gr, bounds b
    where gr.status <> 'ignored'
      and (
        gr.returned_at >= b.starts
        or not exists (
          select 1 from public.error_events o
          where o.fingerprint = gr.fingerprint and o.created_at < b.starts
            and o.origin is distinct from 'dev'
        )
      )
  )
  select jsonb_build_object(
    'new_errors', (select count(*) from fresh),
    'error_occurrences', (select coalesce(sum(n), 0) from grouped where status <> 'ignored'),
    'top_errors', coalesce((
      select jsonb_agg(jsonb_build_object('code', t.code, 'message', left(t.message, 120), 'occurrences', t.n)
                       order by t.n desc)
      from (select * from fresh order by n desc, code limit 3) t
    ), '[]'::jsonb),
    'resolved_errors', (
      select count(*) from public.error_groups g, bounds b
      where g.status = 'resolved' and g.resolved_at >= b.starts and g.resolved_at < b.ends
    ),
    'reports', (
      select count(*) from public.bug_reports r, bounds b
      where r.created_at >= b.starts and r.created_at < b.ends
    ),
    'ideas', (
      select count(*) from public.feature_requests f, bounds b
      where f.created_at >= b.starts and f.created_at < b.ends
    ),
    'survey', (
      select count(*) from public.satisfaction_responses s, bounds b
      where s.created_at >= b.starts and s.created_at < b.ends
    )
  );
$$;
revoke all on function public.admin_digest_facts(date) from public, anon, authenticated;
grant execute on function public.admin_digest_facts(date) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Trusted devices of the administration
-- ---------------------------------------------------------------------------

create table public.admin_trusted_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- SHA-256 of the 32-byte token in the browser's cookie; the token itself is never stored.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- The browser and device class ("Safari · desktop"), never the User-Agent.
  label text check (char_length(label) between 1 and 80),
  ip_hash text check (ip_hash ~ '^[0-9a-f]{16,64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '7 days 1 minute')
);
comment on table public.admin_trusted_devices is
  'Browsers an administrator let skip the code for 7 days (step 32.4). Server only; written through the admin_trusted_* functions.';
create index admin_trusted_devices_user_idx on public.admin_trusted_devices (user_id, created_at desc);
alter table public.admin_trusted_devices enable row level security;
-- No policies: the client can neither read nor write it.
revoke all on table public.admin_trusted_devices from anon, authenticated;

-- The admin session a trusted device opened (null = opened with the code).
alter table public.admin_sessions
  add column trusted_device_id uuid references public.admin_trusted_devices (id) on delete set null;

-- The owner's switch (app_settings 'admin_trusted_devices' = { enabled }), off without a row.
create or replace function public.admin_trusted_devices_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case when jsonb_typeof(s.value -> 'enabled') = 'boolean' then (s.value ->> 'enabled')::boolean end
     from public.app_settings s where s.key = 'admin_trusted_devices'),
    false
  );
$$;
revoke all on function public.admin_trusted_devices_enabled() from public, anon, authenticated;
grant execute on function public.admin_trusted_devices_enabled() to service_role;

-- The gate of step 27.2, with a second way in: an aal1 session the server
-- opened at a sign-in from a trusted device (password + the device's token)
-- passes while the switch is on and the device is live. 'factor' says which.
create or replace function public.admin_session_touch(_activity boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  _sid uuid;
  _totp_at timestamptz;
  _now timestamptz := now();
  _row public.admin_sessions;
  _role text;
  _level text;
  _factor text;
begin
  if _uid is null then
    return jsonb_build_object('status', 'denied');
  end if;
  if public.has_role(_uid, 'owner') then
    _role := 'owner';
    _level := 'full';
  elsif public.has_role(_uid, 'admin') then
    _role := 'admin';
    select coalesce(r.level, 'limited') into _level
    from public.user_roles r where r.user_id = _uid and r.role = 'admin';
  end if;
  if _role is null then
    return jsonb_build_object('status', 'denied');
  end if;

  if coalesce(_claims ->> 'session_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    return jsonb_build_object('status', 'denied');
  end if;
  _sid := (_claims ->> 'session_id')::uuid;

  if _claims ->> 'aal' = 'aal2' then
    _factor := 'totp';
    _totp_at := public.jwt_totp_at(_claims);
    if _totp_at is null then
      return jsonb_build_object('status', 'denied');
    end if;
    select * into _row from public.admin_sessions where session_id = _sid for update;
    if not found then
      if _totp_at < _now - interval '8 hours' then
        return jsonb_build_object('status', 'expired');
      end if;
      delete from public.admin_sessions where last_seen_at < _now - interval '30 days';
      insert into public.admin_sessions (session_id, user_id, started_at, last_seen_at)
      values (_sid, _uid, least(_totp_at, _now), _now)
      on conflict (session_id) do nothing;
      select * into _row from public.admin_sessions where session_id = _sid for update;
    end if;
  else
    -- Only a session the server opened for a trusted device; never created here.
    _factor := 'trusted';
    select * into _row from public.admin_sessions where session_id = _sid for update;
    if not found or _row.trusted_device_id is null or not public.admin_trusted_devices_enabled() then
      return jsonb_build_object('status', 'denied');
    end if;
    if not exists (
      select 1 from public.admin_trusted_devices d
      where d.id = _row.trusted_device_id
        and d.user_id = _uid
        and d.revoked_at is null
        and d.expires_at > _now
    ) then
      return jsonb_build_object('status', 'denied');
    end if;
  end if;

  if _row.user_id is distinct from _uid then
    return jsonb_build_object('status', 'denied');
  end if;
  if _row.ended_at is not null then
    return jsonb_build_object('status', 'ended');
  end if;
  if _row.started_at <= _now - interval '8 hours' then
    update public.admin_sessions set ended_at = _now where session_id = _sid;
    return jsonb_build_object('status', 'expired');
  end if;
  if _row.last_seen_at <= _now - interval '30 minutes' then
    update public.admin_sessions set ended_at = _now where session_id = _sid;
    return jsonb_build_object('status', 'idle');
  end if;

  if _activity then
    update public.admin_sessions set last_seen_at = _now where session_id = _sid
    returning * into _row;
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'user_id', _uid,
    'role', _role,
    'level', _level,
    'factor', _factor,
    'session_id', _sid,
    'expires_at', _row.started_at + interval '8 hours',
    'idle_at', _row.last_seen_at + interval '30 minutes'
  );
end;
$$;
revoke execute on function public.admin_session_touch(boolean) from public, anon;
grant execute on function public.admin_session_touch(boolean) to authenticated;

-- Only the owner, and always with the code: the Administrators section and
-- the switch of trusted devices.
create or replace function public.admin_require_sole_owner()
returns void
language plpgsql
set search_path = ''
as $$
declare
  _touched jsonb := public.admin_session_touch(true);
begin
  if coalesce(_touched ->> 'status', '') <> 'ok' or _touched ->> 'role' is distinct from 'owner' then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if _touched ->> 'factor' is distinct from 'totp' then
    raise exception 'code_required' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.admin_require_sole_owner() from public, anon, authenticated;

-- A device to trust, right after its code: the server calls it with the user
-- of the session that just reached aal2. At most 10 live devices per person:
-- the oldest goes. Returns the device's id.
create or replace function public.admin_trusted_device_add(
  _user_id uuid,
  _token_hash text,
  _label text default null,
  _ip_hash text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _id uuid;
begin
  if not public.admin_trusted_devices_enabled() then
    raise exception 'trusted_devices_off' using errcode = '42501';
  end if;
  if _user_id is null or not (public.has_role(_user_id, 'owner') or public.has_role(_user_id, 'admin')) then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  insert into public.admin_trusted_devices (user_id, token_hash, label, ip_hash, expires_at)
  values (_user_id, _token_hash, nullif(left(btrim(_label), 80), ''), _ip_hash, now() + interval '7 days')
  returning id into _id;

  update public.admin_trusted_devices set revoked_at = now()
  where id in (
    select d.id from public.admin_trusted_devices d
    where d.user_id = _user_id and d.revoked_at is null and d.expires_at > now()
    order by d.created_at desc
    offset 10
  );

  insert into public.admin_audit (user_id, kind, target, ip_hash, detail)
  values (_user_id, 'update', 'security.trusted_devices', _ip_hash,
          jsonb_build_object('action', 'add', 'device', _id));
  return _id;
end;
$$;
revoke all on function public.admin_trusted_device_add(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_trusted_device_add(uuid, text, text, text) to service_role;

-- The sign-in from a trusted device: after the password, the server hands
-- the new (aal1) session, the device and its token's hash. True when the
-- admin session is open; false for anything that does not match.
create or replace function public.admin_trusted_session_open(
  _user_id uuid,
  _session_id uuid,
  _device_id uuid,
  _token_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _now timestamptz := now();
  _owner uuid;
begin
  if _user_id is null or _session_id is null or _device_id is null
     or not public.admin_trusted_devices_enabled()
     or not (public.has_role(_user_id, 'owner') or public.has_role(_user_id, 'admin')) then
    return false;
  end if;
  if not exists (
    select 1 from public.admin_trusted_devices d
    where d.id = _device_id and d.user_id = _user_id and d.token_hash = _token_hash
      and d.revoked_at is null and d.expires_at > _now
  ) then
    return false;
  end if;
  select s.user_id into _owner from public.admin_sessions s where s.session_id = _session_id;
  if found then
    return false;
  end if;
  insert into public.admin_sessions (session_id, user_id, started_at, last_seen_at, trusted_device_id)
  values (_session_id, _user_id, _now, _now, _device_id)
  on conflict (session_id) do nothing;
  update public.admin_trusted_devices set last_used_at = _now where id = _device_id;
  return true;
end;
$$;
revoke all on function public.admin_trusted_session_open(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_trusted_session_open(uuid, uuid, uuid, text) to service_role;

-- The owner's switch. Off revokes every trusted device at once.
create or replace function public.admin_set_trusted_devices(_enabled boolean, _ip_hash text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _old boolean;
  _revoked integer := 0;
begin
  perform public.admin_require_sole_owner();
  if _enabled is null then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  _old := public.admin_trusted_devices_enabled();
  insert into public.app_settings (key, value, updated_at, updated_by)
  values ('admin_trusted_devices', jsonb_build_object('enabled', _enabled), now(), _uid)
  on conflict (key) do update
    set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  if not _enabled then
    update public.admin_trusted_devices set revoked_at = now() where revoked_at is null;
    get diagnostics _revoked = row_count;
  end if;
  insert into public.admin_audit (user_id, kind, target, ip_hash, detail)
  values (_uid, 'update', 'settings.admin_trusted_devices', _ip_hash,
          jsonb_build_object('key', 'admin_trusted_devices',
                             'from', jsonb_build_object('enabled', _old),
                             'to', jsonb_build_object('enabled', _enabled),
                             'revoked', _revoked));
  return _old;
end;
$$;
revoke all on function public.admin_set_trusted_devices(boolean, text) from public, anon;
grant execute on function public.admin_set_trusted_devices(boolean, text) to authenticated;

-- Removing a trusted device: one's own with a live admin session; anyone's
-- only the owner, with the code. Its admin sessions stop at once (the gate
-- checks the device on every request).
create or replace function public.admin_trusted_device_revoke(_id uuid, _ip_hash text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _touched jsonb := public.admin_session_touch(true);
  _device public.admin_trusted_devices;
begin
  if coalesce(_touched ->> 'status', '') <> 'ok' then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  select * into _device from public.admin_trusted_devices d where d.id = _id for update;
  if not found then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  if _device.user_id is distinct from _uid then
    perform public.admin_require_sole_owner();
  end if;
  if _device.revoked_at is not null then
    return false;
  end if;
  update public.admin_trusted_devices set revoked_at = now() where id = _id;
  insert into public.admin_audit (user_id, kind, target, ip_hash, detail)
  values (_uid, 'update', 'security.trusted_devices', _ip_hash,
          jsonb_build_object('action', 'revoke', 'device', _id, 'user', _device.user_id));
  return true;
end;
$$;
revoke all on function public.admin_trusted_device_revoke(uuid, text) from public, anon;
grant execute on function public.admin_trusted_device_revoke(uuid, text) to authenticated;

-- Publishing (or restoring) the plan catalog and changing a partner payout
-- want the code even on a trusted device: any signed-in caller needs aal2.
-- The server's own writes (no auth.uid()) are not touched.
create or replace function public.admin_sensitive_requires_code()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'code_required' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.admin_sensitive_requires_code() from public, anon, authenticated;

create trigger plan_catalog_versions_publish_code
  before insert or update of status on public.plan_catalog_versions
  for each row
  when (new.status = 'published')
  execute function public.admin_sensitive_requires_code();

create trigger partner_payouts_status_code
  before update of status on public.partner_payouts
  for each row
  when (new.status is distinct from old.status)
  execute function public.admin_sensitive_requires_code();

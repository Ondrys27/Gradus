-- =============================================================================
-- Step 38.3: how many people have their AI connected (MCP) and whether it
-- saves the built-in Grady's costs. Only the operator's counts:
--   * two daily metrics, the share of the accounts active in the last 30
--     days that have a live connection / that called a tool (metrics_daily
--     keeps them nightly like the others; the history is in the next file),
--   * metric_mcp_adoption (totals, by AI and level, costs with and without a
--     connection), metric_mcp_funnel (the window of 38.2 from the analytics
--     events) and metric_mcp_accounts (the list, filter, sort, pages),
--     callable by the server only.
-- Additive: a replaced function with the same signature and new functions.
-- =============================================================================

-- The daily metrics, with the two of the AI connection (38.3).
create or replace function public.metric_daily_keys()
returns table (metric_key text, segmentable boolean, device boolean)
language sql
immutable
set search_path = ''
as $$
  values
    ('signups', true, false),
    ('users_total', true, false),
    ('dau', true, true),
    ('wau', true, true),
    ('mau', true, true),
    ('stickiness', true, true),
    ('new_active', true, true),
    ('returning_active', true, true),
    ('churned', true, true),
    ('sessions', true, true),
    ('app_minutes', true, true),
    ('ai_calls', true, false),
    ('ai_cost_usd', true, false),
    ('places_requests', true, true),
    ('emails_sent', true, true),
    ('xp_awarded', true, false),
    ('events', true, true),
    ('errors', false, false),
    ('mcp_connected_share', true, false),
    ('mcp_used_share', true, false);
$$;

-- One daily metric for one day. _users is metric_users() for the segment;
-- null when the metric does not apply to a device segment.
create or replace function public.metric_daily_value(
  _metric text,
  _day date,
  _tz text,
  _users uuid[],
  _device text default null
)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  _start timestamptz := public.metric_day_start(_day, _tz);
  _end timestamptz := public.metric_day_start(_day + 1, _tz);
  _active text[] := public.metric_active_events();
  _supports_device boolean;
  _a numeric;
  _b numeric;
  _n numeric;
begin
  select k.device into _supports_device from public.metric_daily_keys() k where k.metric_key = _metric;
  if not found then
    raise exception 'unknown daily metric %', _metric using errcode = '22023';
  end if;
  if _device is not null and not _supports_device then
    return null;
  end if;

  case _metric
  when 'signups' then
    select count(*) into _a from public.profiles p
    where p.id = any(_users) and p.created_at >= _start and p.created_at < _end;
  when 'users_total' then
    select count(*) into _a from public.profiles p
    where p.id = any(_users) and p.created_at < _end;
  when 'dau', 'wau', 'mau' then
    select count(distinct e.user_id) into _a
    from public.analytics_events e
    where e.user_id = any(_users)
      and e.event = any(_active)
      and (_device is null or e.device = _device)
      and e.created_at >= public.metric_day_start(
            _day - case _metric when 'dau' then 0 when 'wau' then 6 else 29 end, _tz)
      and e.created_at < _end;
  when 'stickiness' then
    _a := public.metric_daily_value('dau', _day, _tz, _users, _device);
    _b := public.metric_daily_value('mau', _day, _tz, _users, _device);
    _a := case when _b > 0 then round(_a / _b, 4) else 0 end;
  when 'new_active', 'returning_active' then
    -- New: the day is the first day they were ever active.
    select count(*) filter (where not earlier.any_before), count(*) filter (where earlier.any_before)
    into _a, _b
    from (
      select distinct e.user_id
      from public.analytics_events e
      where e.user_id = any(_users) and e.event = any(_active)
        and (_device is null or e.device = _device)
        and e.created_at >= _start and e.created_at < _end
    ) today
    cross join lateral (
      select exists (
        select 1 from public.analytics_events p
        where p.user_id = today.user_id and p.event = any(_active) and p.created_at < _start
      ) as any_before
    ) earlier;
    if _metric = 'returning_active' then
      _a := _b;
    end if;
  when 'churned' then
    -- Were active once, then 14 days without a meaningful action.
    select count(*) into _a
    from unnest(_users) as u(id)
    cross join lateral (
      select e.created_at
      from public.analytics_events e
      where e.user_id = u.id and e.event = any(_active) and e.created_at < _end
        and (_device is null or e.device = _device)
      order by e.created_at desc
      limit 1
    ) last_action
    where last_action.created_at < _end - interval '14 days';
  when 'sessions' then
    select count(*) into _a from public.app_sessions s
    where s.user_id = any(_users) and (_device is null or s.device = _device)
      and s.started_at >= _start and s.started_at < _end;
  when 'app_minutes' then
    select coalesce(round(sum(extract(epoch from s.last_seen_at - s.started_at)) / 60, 1), 0) into _a
    from public.app_sessions s
    where s.user_id = any(_users) and (_device is null or s.device = _device)
      and s.started_at >= _start and s.started_at < _end;
  when 'ai_calls' then
    select count(*) into _a from public.ai_usage u
    where u.user_id = any(_users) and u.created_at >= _start and u.created_at < _end;
  when 'ai_cost_usd' then
    select coalesce(sum(u.cost_usd), 0) into _a from public.ai_usage u
    where u.user_id = any(_users) and u.created_at >= _start and u.created_at < _end;
  when 'places_requests', 'emails_sent' then
    select count(*) into _a from public.analytics_events e
    where e.event = case _metric when 'places_requests' then 'places_request' else 'email_sent' end
      and e.user_id = any(_users) and (_device is null or e.device = _device)
      and e.created_at >= _start and e.created_at < _end;
  when 'xp_awarded' then
    select coalesce(sum(x.xp), 0) into _a from public.xp_events x
    where x.user_id = any(_users) and x.created_at >= _start and x.created_at < _end;
  when 'events' then
    select count(*) into _a from public.analytics_events e
    where e.user_id = any(_users) and (_device is null or e.device = _device)
      and e.created_at >= _start and e.created_at < _end;
  when 'errors' then
    -- Failed server calls and cron runs, and errors in the browser.
    select count(*) into _a from public.analytics_events e
    where e.created_at >= _start and e.created_at < _end
      and (e.event = 'client_error'
           or (e.event in ('server_call', 'cron_run') and e.props ->> 'ok' = 'false'));
  when 'mcp_connected_share', 'mcp_used_share' then
    -- Of the accounts active in the last 30 days (the same people MAU counts):
    -- the share with a live connection of an AI at the end of the day
    -- (a grant not revoked by then), and the share that called a tool in
    -- those 30 days. Only counts and the account's own id, never a call.
    select
      count(*) filter (where exists (
        select 1 from public.mcp_grants g
        where g.user_id = a.user_id and g.created_at < _end
          and (g.revoked_at is null or g.revoked_at >= _end))),
      count(*) filter (where exists (
        select 1 from public.mcp_calls c
        where c.user_id = a.user_id
          and c.created_at >= public.metric_day_start(_day - 29, _tz) and c.created_at < _end)),
      count(*)
    into _a, _b, _n
    from (
      select distinct e.user_id
      from public.analytics_events e
      where e.user_id = any(_users) and e.event = any(_active)
        and e.created_at >= public.metric_day_start(_day - 29, _tz) and e.created_at < _end
    ) a;
    if _metric = 'mcp_used_share' then
      _a := _b;
    end if;
    _a := case when _n > 0 then round(_a / _n, 4) else 0 end;
  end case;

  return coalesce(_a, 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- Totals: connected and used among the active accounts, by AI and level, costs
-- -----------------------------------------------------------------------------

create or replace function public.metric_mcp_adoption(
  _include_internal boolean default false,
  _segment jsonb default '{}'
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  _tz text := public.metrics_timezone();
  _users uuid[] := public.metric_users(_tz, coalesce(_include_internal, false), coalesce(_segment, '{}'));
  _active text[] := public.metric_active_events();
  _since timestamptz := now() - interval '30 days';
  _result jsonb;
begin
  with active as (
    select distinct e.user_id
    from public.analytics_events e
    where e.user_id = any(_users) and e.event = any(_active) and e.created_at >= _since
  ),
  live as (
    select g.user_id, g.client_name, g.level
    from public.mcp_grants g
    where g.user_id = any(_users) and g.revoked_at is null
  ),
  used as (
    select distinct c.user_id
    from public.mcp_calls c
    where c.user_id = any(_users) and c.created_at >= _since
  ),
  cost as (
    select u.user_id, sum(u.cost_usd) as usd
    from public.ai_usage u
    where u.user_id = any(_users) and u.created_at >= _since
    group by u.user_id
  ),
  marked as (
    select a.user_id,
           exists (select 1 from live l where l.user_id = a.user_id) as connected,
           exists (select 1 from used x where x.user_id = a.user_id) as used,
           coalesce((select c.usd from cost c where c.user_id = a.user_id), 0) as usd
    from active a
  )
  select jsonb_build_object(
    'active', (select count(*) from marked),
    'connected', (select count(*) filter (where connected) from marked),
    'used', (select count(*) filter (where used) from marked),
    'accounts_connected', (select count(distinct user_id) from live),
    'by_client', coalesce((
      select jsonb_agg(jsonb_build_object('client', l.client_name, 'accounts', l.accounts))
      from (
        select client_name, count(distinct user_id) as accounts from live group by client_name
      ) l), '[]'::jsonb),
    'by_level', coalesce((
      select jsonb_agg(jsonb_build_object('level', l.level, 'accounts', l.accounts))
      from (
        select top.level, count(*) as accounts
        from (
          select user_id,
                 case max(case level when 'full' then 3 when 'write' then 2 else 1 end)
                   when 3 then 'full' when 2 then 'write' else 'read' end as level
          from live group by user_id
        ) top
        group by top.level
      ) l), '[]'::jsonb),
    'cost_with', jsonb_build_object(
      'accounts', (select count(*) filter (where connected) from marked),
      'usd', (select coalesce(sum(usd) filter (where connected), 0) from marked)),
    'cost_without', jsonb_build_object(
      'accounts', (select count(*) filter (where not connected) from marked),
      'usd', (select coalesce(sum(usd) filter (where not connected), 0) from marked))
  ) into _result;
  return _result;
end;
$$;

-- -----------------------------------------------------------------------------
-- The window of 38.2 from the analytics events: distinct people per step
-- -----------------------------------------------------------------------------

create or replace function public.metric_mcp_funnel(
  _from date,
  _to date,
  _include_internal boolean default false,
  _segment jsonb default '{}'
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  _tz text := public.metrics_timezone();
  _users uuid[];
  _start timestamptz;
  _end timestamptz;
  _result jsonb;
begin
  perform public.metric_check_range(_from, _to);
  _users := public.metric_users(_tz, coalesce(_include_internal, false), coalesce(_segment, '{}'));
  _start := public.metric_day_start(_from, _tz);
  _end := public.metric_day_start(_to + 1, _tz);
  with e as (
    select x.user_id, x.props ->> 'action' as action, x.props ->> 'client' as client,
           case when (x.props ->> 'index') ~ '^[0-9]{1,2}$' then (x.props ->> 'index')::int end as idx
    from public.analytics_events x
    where x.event = 'ai_connect' and x.user_id = any(_users)
      and x.created_at >= _start and x.created_at < _end
  ),
  picked as (
    select user_id, client from e where action = 'client' and client is not null and client <> 'none'
  ),
  done as (
    select user_id, client from e where action in ('connected', 'extended')
  )
  select jsonb_build_object(
    'shown', (select count(distinct user_id) from e where action = 'shown'),
    'picked', (select count(distinct user_id) from picked),
    'connected', (select count(distinct user_id) from done),
    'none', (select count(distinct user_id) from e where action = 'none'),
    'later', (select count(distinct user_id) from e where action = 'later'),
    'clients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'client', c.client, 'picked', c.picked, 'opened', c.opened, 'connected', c.connected))
      from (
        select k.client,
               (select count(distinct user_id) from picked p where p.client = k.client) as picked,
               (select count(distinct user_id) from e where e.action = 'opened' and e.client = k.client) as opened,
               (select count(distinct user_id) from done d where d.client = k.client) as connected
        from (select distinct client from picked) k
      ) c), '[]'::jsonb),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object('client', s.client, 'index', s.idx, 'users', s.users)
                       order by s.client, s.idx)
      from (
        select client, idx, count(distinct user_id) as users
        from e where action = 'step' and client is not null and idx is not null
        group by client, idx
      ) s), '[]'::jsonb)
  ) into _result;
  return _result;
end;
$$;

-- -----------------------------------------------------------------------------
-- The accounts: connected or not, which AI, last use, calls in 30 days
-- -----------------------------------------------------------------------------

create or replace function public.metric_mcp_accounts(
  _include_internal boolean default false,
  _filter text default 'all',
  _sort text default 'used',
  _limit integer default 25,
  _offset integer default 0,
  _user uuid default null,
  _segment jsonb default '{}'
)
returns table (
  user_id uuid,
  connected boolean,
  clients text[],
  level text,
  connected_at timestamptz,
  last_used_at timestamptz,
  calls_30d bigint,
  total bigint
)
language plpgsql
stable
set search_path = ''
as $$
declare
  _tz text := public.metrics_timezone();
  _users uuid[];
begin
  if _filter not in ('all', 'connected', 'not_connected', 'used', 'idle') then
    raise exception 'unknown filter' using errcode = '22023';
  end if;
  if _sort not in ('used', 'calls', 'connected') then
    raise exception 'unknown sort' using errcode = '22023';
  end if;
  _users := case
    when _user is not null then array[_user]
    else public.metric_users(_tz, coalesce(_include_internal, false), coalesce(_segment, '{}'))
  end;
  return query
  with base as (
    select u.id as uid,
           coalesce(g.clients, '{}') as clients,
           g.level,
           g.connected_at,
           greatest(g.last_grant_use, c.last_call) as last_used_at,
           coalesce(c.calls, 0) as calls_30d
    from unnest(_users) as u(id)
    left join lateral (
      select array_agg(distinct x.client_name order by x.client_name) as clients,
             case max(case x.level when 'full' then 3 when 'write' then 2 else 1 end)
               when 3 then 'full' when 2 then 'write' else 'read' end as level,
             min(x.created_at) as connected_at,
             max(x.last_used_at) as last_grant_use
      from public.mcp_grants x
      where x.user_id = u.id and x.revoked_at is null
    ) g on true
    left join lateral (
      select max(k.created_at) as last_call,
             count(*) filter (where k.created_at >= now() - interval '30 days') as calls
      from public.mcp_calls k
      where k.user_id = u.id
    ) c on true
    where exists (select 1 from public.profiles p where p.id = u.id)
  ),
  marked as (
    select b.*, cardinality(b.clients) > 0 as is_connected from base b
  ),
  picked as (
    select m.* from marked m
    where _user is not null
       or case _filter
            when 'all' then true
            when 'connected' then m.is_connected
            when 'not_connected' then not m.is_connected
            when 'used' then m.calls_30d > 0
            else m.is_connected and m.calls_30d = 0
          end
  )
  select p.uid, p.is_connected, p.clients, p.level, p.connected_at, p.last_used_at, p.calls_30d,
         count(*) over ()
  from picked p
  order by
    case when _sort = 'used' then p.last_used_at end desc nulls last,
    case when _sort = 'calls' then p.calls_30d end desc nulls last,
    case when _sort = 'connected' then p.connected_at end desc nulls last,
    p.uid
  limit greatest(1, least(coalesce(_limit, 25), 100))
  offset greatest(0, coalesce(_offset, 0));
end;
$$;

do $$
declare
  _fn regprocedure;
begin
  for _fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'metric\_mcp\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', _fn);
    execute format('grant execute on function %s to service_role', _fn);
  end loop;
end;
$$;

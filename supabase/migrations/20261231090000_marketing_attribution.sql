-- =============================================================================
-- 34.3 · Where people come from: the waitlist and new accounts with their
-- first touch, tracked links with clicks, and the numbers for marketing
-- =============================================================================
--
--   * waitlist gets the first touch of the visitor (UTM parameters, the
--     channel normalized by src/features/marketing/attribution/sources.ts,
--     the referrer's domain only, the first page, the country from Vercel's
--     header, phone or computer, a partner's code, a tracked link's code)
--     and the invitation after launch (invited_at, the promo code sent).
--     Never an IP address.
--   * signup_attribution: the same for every new account, written by the
--     server at registration. No client reads or writes it.
--   * tracked_links + tracked_link_clicks: links of the marketing with a
--     short code (/x/<code>), clicks per day without anything about who
--     clicked. Server only; links are made by the owner or an administrator
--     (the administration with a live admin session, the connector after the
--     server checked the role), into admin_audit.
--   * marketing_stats / marketing_link_stats / marketing_waitlist_overview:
--     counts only (never e-mails), for the service role.
--   * waitlist_invite_claim / _release: one batch of the invitation, each
--     address at most once.
--
-- Purely additive: new columns that may be null, new tables and functions.

-- -----------------------------------------------------------------------------
-- 1. The first touch with a waitlist entry
-- -----------------------------------------------------------------------------

alter table public.waitlist
  add column if not exists channel text
    check (channel is null or channel ~ '^[a-z0-9][a-z0-9._-]{0,59}$'),
  add column if not exists utm_source text
    check (utm_source is null or char_length(utm_source) between 1 and 100),
  add column if not exists utm_medium text
    check (utm_medium is null or char_length(utm_medium) between 1 and 100),
  add column if not exists utm_campaign text
    check (utm_campaign is null or char_length(utm_campaign) between 1 and 100),
  add column if not exists utm_content text
    check (utm_content is null or char_length(utm_content) between 1 and 100),
  add column if not exists utm_term text
    check (utm_term is null or char_length(utm_term) between 1 and 100),
  add column if not exists referrer_domain text
    check (referrer_domain is null or referrer_domain ~ '^[a-z0-9.-]{1,100}$'),
  add column if not exists landing_page text
    check (landing_page is null or (char_length(landing_page) <= 200 and landing_page like '/%')),
  add column if not exists country text check (country is null or country ~ '^[A-Z]{2}$'),
  add column if not exists device text check (device is null or device in ('mobile', 'desktop')),
  add column if not exists promo_code text check (promo_code is null or promo_code ~ '^[A-Z0-9]{4,16}$'),
  add column if not exists link_code text check (link_code is null or link_code ~ '^[a-z0-9]{4,12}$'),
  add column if not exists first_touch_at timestamptz,
  -- The invitation after launch (Administration → Marketing → Waitlist).
  add column if not exists invited_at timestamptz,
  add column if not exists invite_promo_code text
    check (invite_promo_code is null or invite_promo_code ~ '^[A-Z0-9]{4,16}$');

create index if not exists waitlist_created_idx on public.waitlist (created_at);
create index if not exists waitlist_link_code_idx on public.waitlist (link_code)
  where link_code is not null;

comment on column public.waitlist.channel is
  'Where the person came from, normalized (instagram, google, direct…): src/features/marketing/attribution/sources.ts.';
comment on column public.waitlist.referrer_domain is
  'Only the domain of the page that sent the visitor, never the address.';

-- -----------------------------------------------------------------------------
-- 2. The first touch with a new account
-- -----------------------------------------------------------------------------

create table if not exists public.signup_attribution (
  user_id uuid primary key references auth.users (id) on delete cascade,
  channel text not null default 'direct' check (channel ~ '^[a-z0-9][a-z0-9._-]{0,59}$'),
  utm_source text check (utm_source is null or char_length(utm_source) between 1 and 100),
  utm_medium text check (utm_medium is null or char_length(utm_medium) between 1 and 100),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) between 1 and 100),
  utm_content text check (utm_content is null or char_length(utm_content) between 1 and 100),
  utm_term text check (utm_term is null or char_length(utm_term) between 1 and 100),
  referrer_domain text check (referrer_domain is null or referrer_domain ~ '^[a-z0-9.-]{1,100}$'),
  landing_page text check (landing_page is null or (char_length(landing_page) <= 200 and landing_page like '/%')),
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  device text check (device is null or device in ('mobile', 'desktop')),
  promo_code text check (promo_code is null or promo_code ~ '^[A-Z0-9]{4,16}$'),
  link_code text check (link_code is null or link_code ~ '^[a-z0-9]{4,12}$'),
  first_touch_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists signup_attribution_created_idx on public.signup_attribution (created_at);
create index if not exists signup_attribution_link_code_idx on public.signup_attribution (link_code)
  where link_code is not null;

comment on table public.signup_attribution is
  'Where a new account came from (first touch, 34.3). Written by the server at registration; no client access.';

alter table public.signup_attribution enable row level security;
revoke all on public.signup_attribution from anon, authenticated;
grant select, insert, update, delete on public.signup_attribution to service_role;

-- -----------------------------------------------------------------------------
-- 3. Tracked links and their clicks
-- -----------------------------------------------------------------------------

create table if not exists public.tracked_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]{4,12}$'),
  -- TRACKED_CHANNELS of src/features/marketing/attribution/links.ts.
  channel text not null check (channel in (
    'instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x', 'email',
    'partner', 'podcast', 'qr', 'ads', 'other'
  )),
  campaign text not null check (campaign ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  content text check (content is null or content ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  target_path text not null default '/' check (target_path ~ '^/[a-z0-9/_-]{0,80}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists tracked_links_combination_idx
  on public.tracked_links (channel, campaign, coalesce(content, ''), target_path);

create table if not exists public.tracked_link_clicks (
  link_id uuid not null references public.tracked_links (id) on delete cascade,
  -- A day in the zone of the metrics (metrics_timezone()).
  day date not null,
  clicks integer not null default 0 check (clicks >= 0),
  primary key (link_id, day)
);

comment on table public.tracked_links is
  'Links of the marketing with UTM and a short code /x/<code> (34.3). Server only.';
comment on table public.tracked_link_clicks is
  'Clicks of a tracked link per day; nothing about who clicked.';

alter table public.tracked_links enable row level security;
alter table public.tracked_link_clicks enable row level security;
revoke all on public.tracked_links, public.tracked_link_clicks from anon, authenticated;
grant select, insert, update, delete on public.tracked_links, public.tracked_link_clicks to service_role;

-- One click of a short link: the link's parameters for the redirect, and the
-- day's count + 1 (unless _count is false: a robot or a link preview).
create or replace function public.tracked_link_click(_code text, _count boolean default true)
returns table (channel text, campaign text, content text, target_path text, code text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  _link public.tracked_links%rowtype;
begin
  if _code is null or _code !~ '^[a-z0-9]{4,12}$' then
    return;
  end if;
  select * into _link from public.tracked_links l where l.code = _code;
  if not found then
    return;
  end if;
  if coalesce(_count, true) then
    insert into public.tracked_link_clicks as c (link_id, day, clicks)
    values (_link.id, (now() at time zone public.metrics_timezone())::date, 1)
    on conflict (link_id, day) do update set clicks = c.clicks + 1;
  end if;
  return query select _link.channel, _link.campaign, _link.content, _link.target_path, _link.code;
end;
$$;
revoke execute on function public.tracked_link_click(text, boolean) from public, anon, authenticated;
grant execute on function public.tracked_link_click(text, boolean) to service_role;

-- A new tracked link, or the one that already has this channel, campaign,
-- content and page. Only for an owner or administrator of the app (_by); the
-- server calls it for the connector after checking the role, the
-- administration through admin_tracked_link_create. Into admin_audit.
create or replace function public.tracked_link_create(
  _by uuid,
  _channel text,
  _campaign text,
  _content text,
  _target text,
  _via text,
  _ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _alphabet constant text := '23456789abcdefghjkmnpqrstuvwxyz';
  _existing record;
  _id uuid;
  _code text;
  _tries integer := 0;
begin
  if _by is null or not (public.has_role(_by, 'owner') or public.has_role(_by, 'admin')) then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if _channel is null
     or _channel not in ('instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x', 'email',
                         'partner', 'podcast', 'qr', 'ads', 'other')
     or _campaign is null or _campaign !~ '^[a-z0-9][a-z0-9_-]{0,59}$'
     or (_content is not null and _content !~ '^[a-z0-9][a-z0-9_-]{0,59}$')
     or _target is null or _target !~ '^/[a-z0-9/_-]{0,80}$'
     or _via is null or _via not in ('admin', 'mcp') then
    raise exception 'invalid_value' using errcode = '22023';
  end if;

  select l.id, l.code into _existing
  from public.tracked_links l
  where l.channel = _channel and l.campaign = _campaign
    and coalesce(l.content, '') = coalesce(_content, '') and l.target_path = _target;
  if found then
    return jsonb_build_object('id', _existing.id, 'code', _existing.code, 'created', false);
  end if;

  loop
    _tries := _tries + 1;
    _code := '';
    for _i in 1..6 loop
      _code := _code || substr(_alphabet, 1 + floor(random() * length(_alphabet))::integer, 1);
    end loop;
    begin
      insert into public.tracked_links (code, channel, campaign, content, target_path, created_by)
      values (_code, _channel, _campaign, _content, _target, _by)
      returning id into _id;
      exit;
    exception when unique_violation then
      -- The same link from a call at the same moment: hand that one back.
      select l.id, l.code into _existing
      from public.tracked_links l
      where l.channel = _channel and l.campaign = _campaign
        and coalesce(l.content, '') = coalesce(_content, '') and l.target_path = _target;
      if found then
        return jsonb_build_object('id', _existing.id, 'code', _existing.code, 'created', false);
      end if;
      if _tries >= 8 then
        raise;
      end if;
    end;
  end loop;

  insert into public.admin_audit (user_id, kind, target, ip_hash, detail)
  values (
    _by, 'update', 'marketing.links', _ip_hash,
    jsonb_build_object('link', _id, 'channel', _channel, 'campaign', _campaign,
                       'content', _content, 'target', _target, 'via', _via)
  );
  return jsonb_build_object('id', _id, 'code', _code, 'created', true);
end;
$$;
revoke execute on function public.tracked_link_create(uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.tracked_link_create(uuid, text, text, text, text, text, text)
  to service_role;

-- The administration's way: the owner or an administrator of any level with
-- a live admin session (like the promo codes).
create or replace function public.admin_tracked_link_create(
  _channel text,
  _campaign text,
  _content text,
  _target text,
  _ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(public.admin_session_touch(true) ->> 'status', '') <> 'ok' then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  return public.tracked_link_create(auth.uid(), _channel, _campaign, _content, _target, 'admin', _ip_hash);
end;
$$;
revoke all on function public.admin_tracked_link_create(text, text, text, text, text) from public, anon;
grant execute on function public.admin_tracked_link_create(text, text, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. The numbers (counts only, never an e-mail)
-- -----------------------------------------------------------------------------

-- Waitlist entries and new accounts of a period by day, channel, campaign,
-- content or tracked link ('all' = one row), with the clicks of tracked
-- links of the same key. A waitlist entry has an account when an account
-- with its e-mail exists; an account pays once it has a paid payment.
-- Without _include_internal the tests' addresses (@gradus.local) and the
-- internal accounts are left out.
create or replace function public.marketing_stats(
  _from date,
  _to date,
  _group text,
  _include_internal boolean default false,
  _tz text default 'Europe/Prague'
)
returns table (
  key text,
  clicks bigint,
  waitlist bigint,
  confirmed bigint,
  with_account bigint,
  accounts bigint,
  paying bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.metric_check_range(_from, _to);
  if _group is null or _group not in ('day', 'source', 'campaign', 'content', 'link', 'all') then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  return query
  with w as (
    select
      case _group
        when 'day' then to_char((wl.created_at at time zone _tz)::date, 'YYYY-MM-DD')
        when 'source' then coalesce(wl.channel, 'direct')
        when 'campaign' then wl.utm_campaign
        when 'content' then wl.utm_content
        when 'link' then wl.link_code
        else 'all'
      end as k,
      (wl.confirmed_at is not null)::int as is_confirmed,
      (exists (select 1 from auth.users u where lower(u.email) = wl.email))::int as has_account
    from public.waitlist wl
    where wl.created_at >= public.metric_day_start(_from, _tz)
      and wl.created_at < public.metric_day_start(_to + 1, _tz)
      and (coalesce(_include_internal, false) or wl.email not like '%@gradus.local')
  ),
  a as (
    select
      case _group
        when 'day' then to_char((sa.created_at at time zone _tz)::date, 'YYYY-MM-DD')
        when 'source' then sa.channel
        when 'campaign' then sa.utm_campaign
        when 'content' then sa.utm_content
        when 'link' then sa.link_code
        else 'all'
      end as k,
      (exists (
        select 1 from public.payments p where p.user_id = sa.user_id and p.status = 'paid'
      ))::int as is_paying
    from public.signup_attribution sa
    where sa.created_at >= public.metric_day_start(_from, _tz)
      and sa.created_at < public.metric_day_start(_to + 1, _tz)
      and (coalesce(_include_internal, false) or not public.is_internal_account(sa.user_id))
  ),
  c as (
    select
      case _group
        when 'day' then to_char(lc.day, 'YYYY-MM-DD')
        when 'source' then l.channel
        when 'campaign' then l.campaign
        when 'content' then l.content
        when 'link' then l.code
        else 'all'
      end as k,
      lc.clicks as n
    from public.tracked_link_clicks lc
    join public.tracked_links l on l.id = lc.link_id
    where lc.day between _from and _to
  ),
  u as (
    select w.k, 0 as n, 1 as wn, w.is_confirmed as wc, w.has_account as wa, 0 as an, 0 as ap from w
    union all
    select a.k, 0, 0, 0, 0, 1, a.is_paying from a
    union all
    select c.k, c.n, 0, 0, 0, 0, 0 from c
  )
  select
    u.k,
    sum(u.n)::bigint,
    sum(u.wn)::bigint,
    sum(u.wc)::bigint,
    sum(u.wa)::bigint,
    sum(u.an)::bigint,
    sum(u.ap)::bigint
  from u
  group by u.k
  order by
    case when _group = 'day' then u.k end,
    sum(u.an) + sum(u.wn) desc,
    sum(u.n) desc,
    u.k
  limit 400;
end;
$$;
revoke execute on function public.marketing_stats(date, date, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.marketing_stats(date, date, text, boolean, text) to service_role;

-- Every tracked link with its clicks, waitlist entries, new accounts and
-- paying accounts of the period, newest link first.
create or replace function public.marketing_link_stats(
  _from date,
  _to date,
  _include_internal boolean default false,
  _tz text default 'Europe/Prague'
)
returns table (
  id uuid,
  code text,
  channel text,
  campaign text,
  content text,
  target_path text,
  created_at timestamptz,
  clicks bigint,
  waitlist bigint,
  accounts bigint,
  paying bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  _start timestamptz;
  _end timestamptz;
begin
  perform public.metric_check_range(_from, _to);
  _start := public.metric_day_start(_from, _tz);
  _end := public.metric_day_start(_to + 1, _tz);
  return query
  select
    l.id,
    l.code,
    l.channel,
    l.campaign,
    l.content,
    l.target_path,
    l.created_at,
    coalesce((
      select sum(lc.clicks) from public.tracked_link_clicks lc
      where lc.link_id = l.id and lc.day between _from and _to
    ), 0)::bigint,
    (
      select count(*) from public.waitlist wl
      where wl.link_code = l.code and wl.created_at >= _start and wl.created_at < _end
        and (coalesce(_include_internal, false) or wl.email not like '%@gradus.local')
    )::bigint,
    (
      select count(*) from public.signup_attribution sa
      where sa.link_code = l.code and sa.created_at >= _start and sa.created_at < _end
        and (coalesce(_include_internal, false) or not public.is_internal_account(sa.user_id))
    )::bigint,
    (
      select count(*) from public.signup_attribution sa
      where sa.link_code = l.code and sa.created_at >= _start and sa.created_at < _end
        and (coalesce(_include_internal, false) or not public.is_internal_account(sa.user_id))
        and exists (select 1 from public.payments p where p.user_id = sa.user_id and p.status = 'paid')
    )::bigint
  from public.tracked_links l
  order by l.created_at desc, l.code
  limit 500;
end;
$$;
revoke execute on function public.marketing_link_stats(date, date, boolean, text)
  from public, anon, authenticated;
grant execute on function public.marketing_link_stats(date, date, boolean, text) to service_role;

-- The waitlist as it is now: everybody, the confirmed, who of them has an
-- account, who was invited and who could be invited (confirmed, no account,
-- not invited yet).
create or replace function public.marketing_waitlist_overview(_include_internal boolean default false)
returns table (total bigint, confirmed bigint, with_account bigint, invited bigint, invitable bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with w as (
    select
      wl.confirmed_at is not null as is_confirmed,
      wl.invited_at is not null as is_invited,
      exists (select 1 from auth.users u where lower(u.email) = wl.email) as has_account
    from public.waitlist wl
    where coalesce(_include_internal, false) or wl.email not like '%@gradus.local'
  )
  select
    count(*)::bigint,
    count(*) filter (where w.is_confirmed)::bigint,
    count(*) filter (where w.is_confirmed and w.has_account)::bigint,
    count(*) filter (where w.is_invited)::bigint,
    count(*) filter (where w.is_confirmed and not w.is_invited and not w.has_account)::bigint
  from w;
$$;
revoke execute on function public.marketing_waitlist_overview(boolean) from public, anon, authenticated;
grant execute on function public.marketing_waitlist_overview(boolean) to service_role;

-- -----------------------------------------------------------------------------
-- 5. The invitation of the waitlist after launch
-- -----------------------------------------------------------------------------

-- One batch: confirmed addresses without an account that were never invited,
-- oldest confirmation first, marked invited in the same statement (a second
-- click at the same moment takes other rows). The server sends and gives
-- back what failed with waitlist_invite_release.
create or replace function public.waitlist_invite_claim(
  _limit integer,
  _promo text,
  _include_internal boolean default false
)
returns table (id uuid, email text, locale text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if _limit is null or _limit < 1 or _limit > 200 then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  if _promo is not null and _promo !~ '^[A-Z0-9]{4,16}$' then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  return query
  with picked as (
    select wl.id as picked_id
    from public.waitlist wl
    where wl.confirmed_at is not null
      and wl.invited_at is null
      and (coalesce(_include_internal, false) or wl.email not like '%@gradus.local')
      and not exists (select 1 from auth.users u where lower(u.email) = wl.email)
    order by wl.confirmed_at, wl.id
    limit _limit
    for update of wl skip locked
  )
  update public.waitlist w
  set invited_at = now(), invite_promo_code = _promo
  from picked
  where w.id = picked.picked_id
  returning w.id, w.email, w.locale;
end;
$$;
revoke execute on function public.waitlist_invite_claim(integer, text, boolean) from public, anon, authenticated;
grant execute on function public.waitlist_invite_claim(integer, text, boolean) to service_role;

-- An invitation that could not be sent goes back to the waiting ones.
create or replace function public.waitlist_invite_release(_ids uuid[])
returns integer
language sql
security definer
set search_path = ''
as $$
  with released as (
    update public.waitlist w
    set invited_at = null, invite_promo_code = null
    where w.id = any (coalesce(_ids, '{}'::uuid[]))
    returning 1
  )
  select count(*)::integer from released;
$$;
revoke execute on function public.waitlist_invite_release(uuid[]) from public, anon, authenticated;
grant execute on function public.waitlist_invite_release(uuid[]) to service_role;

-- -----------------------------------------------------------------------------
-- 6. The analytics catalog (events.ts)
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('marketing_link_created', 'platform', false),
  ('waitlist_invites_sent', 'platform', false)
on conflict (event) do nothing;

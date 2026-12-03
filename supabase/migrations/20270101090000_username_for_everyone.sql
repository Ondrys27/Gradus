-- =============================================================================
-- 34.4 · A username (@name) for every account, from the moment it exists
-- =============================================================================
--
--   * profiles_username_guard (before insert) now gives every new profile a
--     username when none is given: from the first and last name (the
--     profile's name, else the sign-up metadata), else from the part of the
--     e-mail before "@"; lower case, no diacritics, a-z 0-9 _ ., 3–20
--     characters, a number added when taken (ondrej.otava, ondrej.otava2),
--     never a reserved word (admin, gradus, support…) or an unsuitable one.
--     Every path that makes an account inserts its profile, so all of them
--     are covered: the website, a worker's invite, an administrator's
--     invite, the tests' accounts, the showcase.
--     The same rules in TypeScript: src/features/profile/username.ts (Vitest
--     compares both in username-schema.test.ts).
--   * Two sign-ups wanting the same name never fail: picking a name takes an
--     advisory lock for the transaction, so the second one sees the first
--     and takes the next number.
--   * profiles.username_generated: the name came from the database. The
--     first change away from it is free (no 30-day wait, the generated one is
--     not reserved), so the step of the wizard can change it. Only the
--     database sets it.
--   * profiles.username_notice_pending: Grady says once "you have a new
--     username" (set for existing accounts by the next migration). The
--     client may only switch it off.
--   * A client may not take a reserved or unsuitable name; username_available
--     says no to them and username_suggestions offers three free ones.
--   * The administration's user search finds an account by its @username,
--     the search (⌘K, mentions in notes) finds a worker by theirs.
--
-- Purely additive: new columns with defaults, new functions, functions
-- replaced with new definitions. Filling the names of existing accounts and
-- NOT NULL are in 20270101090100_username_backfill.sql.

-- pg_trgm before the search function below sets its threshold.
select extensions.similarity('', '');

-- -----------------------------------------------------------------------------
-- 1. Columns
-- -----------------------------------------------------------------------------

alter table public.profiles
  add column if not exists username_generated boolean not null default false,
  add column if not exists username_notice_pending boolean not null default false;

comment on column public.profiles.username_generated is
  'The username was picked by the database (34.4); the first change away from it is free. Only the database sets it.';
comment on column public.profiles.username_notice_pending is
  'Grady still has to say once that the account got a username (34.4, existing accounts). The client may only switch it off.';

-- -----------------------------------------------------------------------------
-- 2. The rules: reserved and unsuitable names
-- -----------------------------------------------------------------------------

-- The words, in one place (mirrored in src/features/profile/username.ts):
--   reserved = the whole name (without trailing digits) may not be it,
--   word     = no part between dots and underscores may be it,
--   part     = may not appear anywhere (dots and underscores ignored).
create or replace function public.username_rule_words()
returns table (kind text, word text)
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 'reserved', w from unnest(array[
    'admin', 'administrator', 'admins', 'root', 'system', 'sys', 'null', 'undefined',
    'none', 'nobody', 'nikdo', 'nikoho', 'everyone', 'all', 'here', 'channel',
    'gradus', 'grady', 'jarvis', 'support', 'podpora', 'help', 'napoveda',
    'api', 'app', 'www', 'web', 'mail', 'email', 'info', 'noreply', 'no.reply', 'no_reply',
    'postmaster', 'abuse', 'security', 'billing', 'owner', 'majitel', 'staff', 'team',
    'official', 'moderator', 'mod', 'anonymous', 'anon', 'myself', 'self', 'sobe', 'mne',
    'test', 'tester', 'demo', 'ukazka', 'settings', 'nastaveni', 'login', 'signup',
    'register', 'registrace'
  ]) w
  union all
  select 'word', w from unnest(array[
    'fuck', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'pussy', 'porn', 'porno', 'sex', 'anal',
    'nazi', 'hitler', 'kurva', 'kokot', 'pica', 'pico', 'prdel', 'debil', 'idiot', 'kreten',
    'zmrd', 'curak', 'mrdka', 'hovno', 'buzna', 'buzerant', 'negr', 'nigger', 'nigga',
    'retard', 'kunda'
  ]) w
  union all
  select 'part', w from unnest(array['fuck', 'nigger', 'kurva', 'kokot', 'buzerant', 'hitler']) w;
$$;

create or replace function public.username_blocked(_name text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  with n as (
    select lower(coalesce(_name, '')) as name
  ), c as (
    select
      n.name,
      regexp_replace(n.name, '[0-9._]+$', '') as core,
      regexp_replace(n.name, '[._]', '', 'g') as joined
    from n
  )
  select
    exists (
      select 1 from public.username_rule_words() r
      where r.kind = 'reserved' and (r.word = c.name or r.word = c.core)
    )
    or exists (
      select 1
      from unnest(regexp_split_to_array(c.core, '[._]+')) s(part)
      join public.username_rule_words() r
        on r.kind = 'word' and r.word = regexp_replace(s.part, '[0-9]+$', '')
    )
    or exists (
      select 1 from public.username_rule_words() r
      where r.kind = 'part' and strpos(c.joined, r.word) > 0
    )
  from c;
$$;

-- -----------------------------------------------------------------------------
-- 3. From a name or an e-mail to a username
-- -----------------------------------------------------------------------------

-- Lower case without diacritics; apostrophes dropped; anything else than
-- a-z 0-9 . _ becomes a dot; runs of dots and underscores collapse to the
-- first; none at either end. "Ondřej Otava" → "ondrej.otava".
create or replace function public.username_slug(_value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(public.search_norm(coalesce(_value, '')), '[''’`]', '', 'g'),
        '[^a-z0-9._]+', '.', 'g'),
      '([._])[._]+', '\1', 'g'),
    '._');
$$;

-- At most 20 characters: the first and the last part when the whole is
-- longer, cut at 20 when even that is.
create or replace function public.username_fit(_value text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  _v text := coalesce(_value, '');
  _parts text[];
  _short text;
begin
  if char_length(_v) <= 20 then
    return _v;
  end if;
  _parts := regexp_split_to_array(_v, '[._]+');
  if array_length(_parts, 1) >= 2 then
    _short := _parts[1] || '.' || _parts[array_length(_parts, 1)];
    if char_length(_short) <= 20 then
      return _short;
    end if;
  end if;
  return rtrim(left(_v, 20), '._');
end;
$$;

-- The name to start from: the profile's name, else the first and last name,
-- else any name the sign-up sent.
create or replace function public.username_name_of(_display_name text, _meta jsonb)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
    nullif(btrim(_display_name), ''),
    nullif(btrim(concat_ws(' ', _meta ->> 'first_name', _meta ->> 'last_name')), ''),
    nullif(btrim(_meta ->> 'display_name'), ''),
    nullif(btrim(_meta ->> 'full_name'), ''),
    nullif(btrim(_meta ->> 'name'), '')
  );
$$;

-- Taken: another account has it (any case), somebody left it less than 30
-- days ago, or it is not allowed.
create or replace function public.username_taken(_name text, _self uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from public.profiles p
      where lower(p.username) = lower(_name) and p.id is distinct from _self
    )
    or exists (
      select 1 from public.username_reservations r
      where r.username = lower(_name)
        and r.user_id is distinct from _self
        and r.reserved_until > now()
    )
    or public.username_blocked(_name);
$$;
revoke execute on function public.username_taken(text, uuid) from public, anon, authenticated;

-- The username for an account: the name, else the e-mail (before "@" and any
-- "+tag"), else "user"; a name of one or two letters gets a number (jo1,
-- a10). When the name is taken: name2, name3 … (cut so it stays within 20
-- characters), after 50 tries a random number. The caller holds the lock.
create or replace function public.username_generate(_name text, _email text, _self uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  _candidates text[] := array[
    public.username_fit(public.username_slug(_name)),
    public.username_fit(public.username_slug(
      split_part(split_part(coalesce(_email, ''), '@', 1), '+', 1)))
  ];
  _c text;
  _base text;
  _short text;
  _n integer;
  _tries integer := 0;
  _candidate text;
begin
  foreach _c in array _candidates loop
    if char_length(_c) >= 3 and not public.username_blocked(_c) then
      _base := _c;
      exit;
    end if;
    if _short is null and char_length(_c) between 1 and 2 and not public.username_blocked(_c) then
      _short := _c;
    end if;
  end loop;
  if _base is null and _short is not null then
    _base := _short;
    _n := case char_length(_short) when 2 then 1 else 10 end;
  elsif _base is null then
    _base := 'user';
  end if;

  loop
    _candidate := case
      when _n is null then _base
      else rtrim(left(_base, 20 - char_length(_n::text)), '._') || _n::text
    end;
    if _candidate ~ '^[a-z0-9._]{3,20}$' and not public.username_taken(_candidate, _self) then
      return _candidate;
    end if;
    _tries := _tries + 1;
    _n := case
      when _tries > 50 then 10000 + floor(random() * 90000)::integer
      when _n is null then 2
      else _n + 1
    end;
  end loop;
end;
$$;
revoke execute on function public.username_generate(text, text, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. The guard: a name for every new profile, the rules of a change
-- -----------------------------------------------------------------------------

create or replace function public.profiles_username_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _client boolean := auth.uid() is not null;
  _meta jsonb;
  _email text;
begin
  if tg_op = 'INSERT' then
    new.username_changed_at := null;
    if new.username is null or btrim(new.username) = '' then
      -- One name at a time: a second sign-up wanting the same name waits and takes the next.
      perform pg_advisory_xact_lock(hashtext('public.profiles.username'));
      select u.raw_user_meta_data, u.email into _meta, _email
      from auth.users u where u.id = new.id;
      new.username := public.username_generate(
        public.username_name_of(new.display_name, _meta), _email, new.id);
      new.username_generated := true;
    elsif _client then
      new.username_generated := false;
    end if;
    if _client then
      new.username_notice_pending := false;
    end if;
    return new;
  end if;

  if new.username is not distinct from old.username then
    -- Only the database stamps the change and knows where the name came from.
    new.username_changed_at := old.username_changed_at;
    if _client then
      new.username_generated := old.username_generated;
      -- The notice can only go away.
      new.username_notice_pending := old.username_notice_pending and new.username_notice_pending;
    end if;
    return new;
  end if;

  if new.username is null or btrim(new.username) = '' then
    raise exception 'username_required' using errcode = 'P0001',
      hint = 'Every account has a username.';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.profiles.username'));
  if _client and public.username_blocked(new.username) then
    raise exception 'username_not_allowed' using errcode = 'P0001',
      hint = 'This username is reserved or not suitable.';
  end if;
  if _client
     and old.username_changed_at is not null
     and old.username_changed_at > now() - interval '30 days' then
    raise exception 'username_cooldown' using errcode = 'P0001',
      hint = 'The username changes at most once in 30 days.';
  end if;
  if exists (
    select 1 from public.username_reservations r
    where r.username = lower(new.username)
      and r.user_id <> new.id
      and r.reserved_until > now()
  ) then
    raise exception 'username_reserved' using errcode = '23505',
      hint = 'Somebody left this username less than 30 days ago.';
  end if;
  -- Taking one's own reserved name back frees it.
  delete from public.username_reservations r
  where r.username = lower(new.username) and r.user_id = new.id;
  -- A name the database picked goes freely: not reserved, no 30-day wait.
  if old.username is not null and not old.username_generated then
    insert into public.username_reservations (username, user_id, reserved_until)
    values (lower(old.username), old.id, now() + interval '30 days')
    on conflict (username) do update
      set user_id = excluded.user_id,
          reserved_until = excluded.reserved_until,
          created_at = now();
    new.username_changed_at := now();
  else
    new.username_changed_at := old.username_changed_at;
  end if;
  if _client then
    -- Chosen by the person: nothing left to announce.
    new.username_generated := false;
    new.username_notice_pending := false;
  end if;
  return new;
end;
$$;
revoke execute on function public.profiles_username_guard() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Availability and suggestions while typing
-- -----------------------------------------------------------------------------

create or replace function public.username_available(_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _username ~ '^[a-z0-9._]{3,20}$'
    and not public.username_blocked(_username)
    and not exists (
      select 1 from public.profiles
      where lower(username) = lower(_username)
        and id is distinct from auth.uid()
    )
    and not exists (
      select 1 from public.username_reservations r
      where r.username = lower(_username)
        and r.user_id is distinct from auth.uid()
        and r.reserved_until > now()
    );
$$;
revoke execute on function public.username_available(text) from public, anon;
grant execute on function public.username_available(text) to authenticated;

-- Three free names for someone whose wish is taken: from their own name
-- first (jana.novak, jana_novak, jananovak, jana.n, j.novak), then the wish
-- with a number; never their own current one. Only names anybody could
-- check one by one with username_available; nothing about who has the
-- taken ones.
create or replace function public.username_suggestions(_wanted text)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _me uuid := auth.uid();
  _base text := public.username_fit(public.username_slug(_wanted));
  _name text;
  _current text;
  _parts text[];
  _first text;
  _last text;
  _candidates text[] := '{}';
  _out text[] := '{}';
  _c text;
  _n integer := 2;
begin
  if _me is null then
    return _out;
  end if;
  select public.username_slug(public.username_name_of(p.display_name, u.raw_user_meta_data)),
         lower(p.username)
    into _name, _current
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.id = _me;
  _parts := regexp_split_to_array(coalesce(_name, ''), '[._]+');
  if array_length(_parts, 1) >= 2 and _parts[1] <> '' then
    _first := _parts[1];
    _last := _parts[array_length(_parts, 1)];
    _candidates := array[
      _first || '.' || _last,
      _first || '_' || _last,
      _first || _last,
      _first || '.' || left(_last, 1),
      left(_first, 1) || '.' || _last
    ];
  elsif coalesce(_name, '') <> '' then
    _candidates := array[_name];
  end if;
  foreach _c in array _candidates loop
    _c := public.username_fit(_c);
    if _c is distinct from _base
       and _c is distinct from _current
       and _c ~ '^[a-z0-9._]{3,20}$'
       and not (_c = any (_out))
       and not public.username_taken(_c, _me) then
      _out := _out || _c;
    end if;
    exit when coalesce(array_length(_out, 1), 0) >= 3;
  end loop;
  if char_length(_base) < 3 or public.username_blocked(_base) then
    _base := coalesce(nullif(_candidates[1], ''), 'user');
    _base := public.username_fit(_base);
  end if;
  while coalesce(array_length(_out, 1), 0) < 3 and _n < 200 loop
    _c := rtrim(left(_base, 20 - char_length(_n::text)), '._') || _n::text;
    if _c ~ '^[a-z0-9._]{3,20}$'
       and _c is distinct from _current
       and not (_c = any (_out))
       and not public.username_taken(_c, _me) then
      _out := _out || _c;
    end if;
    _n := _n + 1;
  end loop;
  return _out;
end;
$$;
revoke execute on function public.username_suggestions(text) from public, anon;
grant execute on function public.username_suggestions(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. The administration finds an account by its @username
-- -----------------------------------------------------------------------------

create or replace function public.metric_admin_users(
  _tz text default 'Europe/Prague',
  _query text default null,
  _sort text default 'activity',
  _limit integer default 50,
  _offset integer default 0,
  _include_internal boolean default false,
  _segment jsonb default '{}'
)
returns table (
  user_id uuid,
  plan text,
  status text,
  mode text,
  industry text,
  country text,
  role text,
  is_internal boolean,
  signed_up_at timestamptz,
  last_active_at timestamptz,
  ai_cost_usd numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _q text := nullif(btrim(coalesce(_query, '')), '');
  -- The query normalized, its own LIKE wildcards escaped.
  _literal text := replace(replace(replace(public.search_norm(_q), '\', '\\'), '%', '\%'), '_', '\_');
  -- The query read as (the beginning of) a username, with or without "@".
  _username text := replace(replace(replace(
    lower(ltrim(coalesce(_q, ''), '@')), '\', '\\'), '%', '\%'), '_', '\_');
  -- The query read as (the beginning of) a short id: letters and digits only.
  _public text := case
    when upper(regexp_replace(coalesce(_q, ''), '[^0-9A-Za-z]', '', 'g')) ~ '^[0-9A-Z]{3,6}$'
      then upper(regexp_replace(_q, '[^0-9A-Za-z]', '', 'g'))
  end;
  _users uuid[] := public.metric_users(_tz, coalesce(_include_internal, false), coalesce(_segment, '{}'));
begin
  return query
  with activity as (
    select e.user_id, max(e.created_at) as last_active_at
    from public.analytics_events e
    where e.user_id = any(_users)
    group by e.user_id
  ),
  cost as (
    select a.user_id, sum(a.cost_usd) as ai_cost_usd
    from public.ai_usage a
    where a.user_id = any(_users)
    group by a.user_id
  )
  select
    d.user_id, cp.plan_key, cp.status, d.mode, d.industry, d.country, d.role, d.is_internal,
    d.signed_up_at, act.last_active_at, coalesce(c.ai_cost_usd, 0)
  from public.metric_user_dims(_tz) d
  cross join lateral public.current_plan(d.user_id) cp
  left join activity act on act.user_id = d.user_id
  left join cost c on c.user_id = d.user_id
  left join public.profiles p on p.id = d.user_id
  left join auth.users u on u.id = d.user_id
  where d.user_id = any(_users)
    and (
      _q is null
      or d.user_id::text like (_literal || '%') escape '\'
      or public.search_norm(p.display_name) like ('%' || _literal || '%') escape '\'
      or public.search_norm(u.email) like ('%' || _literal || '%') escape '\'
      or (char_length(_username) >= 2 and lower(p.username) like (_username || '%') escape '\')
      or (_public is not null and p.public_id like (_public || '%'))
    )
  order by
    case when _sort = 'cost' then coalesce(c.ai_cost_usd, 0) end desc nulls last,
    case when _sort = 'signup' then d.signed_up_at end desc nulls last,
    act.last_active_at desc nulls last,
    d.signed_up_at desc
  limit greatest(1, least(coalesce(_limit, 50), 200))
  offset greatest(0, coalesce(_offset, 0));
end;
$$;

revoke all on function public.metric_admin_users(text, text, text, integer, integer, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.metric_admin_users(text, text, text, integer, integer, boolean, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- 7. Analytics catalog (mirrors src/lib/analytics/events.ts)
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('username_changed', 'account', true),
  ('jarvis_username_notice', 'jarvis', false)
on conflict (event) do nothing;

-- -----------------------------------------------------------------------------
-- 8. Search: a worker by their @username (search_matches of
--    20261229090000_milestone_tasks_team.sql, only the worker branch changed)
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

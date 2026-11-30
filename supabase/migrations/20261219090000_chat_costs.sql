-- =============================================================================
-- Step 31.1: Grady's chat costs (docs/ai-naklady-chat.md)
--   * attachments.summary: a short summary of a document attached to the
--     chat, written once by the server (a cheap model) and sent with later
--     messages instead of the document. The client has no insert or update
--     policy on attachments (20260928150000), so only the server writes it.
--   * jarvis_conversations.history_summary / history_summary_until: the
--     running summary of the older messages of a conversation (written by
--     the server; the guard refuses it from a client, which may still rename
--     its conversation and touch last_message_at).
--   * ai_usage.message_id: the user message a chat call answered (every round
--     of the tools loop, the routing call and the summaries), so the
--     administration prices one message, not one call. Null on older rows.
--   * app_settings 'grady_chat' (AI and Grady → Chat): attachments on/off,
--     allowed types, the most pages, characters and MB of a file, the model of
--     messages with a file, the cap of one message and of one conversation a
--     day. Checked by valid_grady_chat(), written only through
--     admin_set_app_setting() (owner or full admin, aal2, audited).
--   * jarvis_space_calls() leaves out the summaries: the plan counts answers.
--   * jarvis_conversation_spend(): what one conversation cost since an instant
--     (the per-conversation daily cap), server only.
--   * admin_chat_message_costs() / admin_ai_top_calls(): average and costliest
--     chat message, cache share and the costliest calls, server only.
-- Additive: new nullable columns, indexes, new and replaced functions.
-- =============================================================================

alter table public.attachments
  add column if not exists summary text check (char_length(summary) <= 4000);

alter table public.jarvis_conversations
  add column if not exists history_summary text check (char_length(history_summary) <= 8000),
  add column if not exists history_summary_until timestamptz;

create or replace function public.jarvis_conversations_summary_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_client_request() then
    if tg_op = 'INSERT' then
      if new.history_summary is not null or new.history_summary_until is not null then
        raise exception 'history_summary_is_server_only' using errcode = 'insufficient_privilege';
      end if;
    elsif new.history_summary is distinct from old.history_summary
       or new.history_summary_until is distinct from old.history_summary_until then
      raise exception 'history_summary_is_server_only' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.jarvis_conversations_summary_guard() from public, anon, authenticated;

drop trigger if exists jarvis_conversations_summary_guard on public.jarvis_conversations;
create trigger jarvis_conversations_summary_guard
  before insert or update on public.jarvis_conversations
  for each row execute function public.jarvis_conversations_summary_guard();

alter table public.ai_usage add column if not exists message_id uuid;
create index if not exists ai_usage_message_idx
  on public.ai_usage (message_id) where message_id is not null;
create index if not exists ai_usage_conversation_idx
  on public.ai_usage (conversation_id, created_at) where conversation_id is not null;

-- -----------------------------------------------------------------------------
-- The chat's settings
-- -----------------------------------------------------------------------------

-- The shape only, as valid_grady_models: the catalog of models and file types
-- lives in the code (src/features/grady/chat-settings.ts), which falls back to
-- the defaults for anything it no longer knows.
create or replace function public.valid_grady_chat(_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(_value) is distinct from 'object' then false
    else coalesce(
      (select count(*) = 8 and bool_and(k in (
          'attachments', 'file_kinds', 'max_pages', 'max_chars', 'max_file_mb',
          'attachment_model', 'message_cap_usd', 'conversation_day_cap_usd'))
       from jsonb_object_keys(_value) as k)
      and jsonb_typeof(_value -> 'attachments') = 'boolean'
      and jsonb_typeof(_value -> 'file_kinds') = 'array'
      and jsonb_array_length(_value -> 'file_kinds') <= 20
      and (select coalesce(bool_and(jsonb_typeof(e) = 'string' and (e #>> '{}') ~ '^[a-z]{2,10}$'), true)
           from jsonb_array_elements(_value -> 'file_kinds') as e)
      and jsonb_typeof(_value -> 'max_pages') = 'number'
      and (_value ->> 'max_pages')::numeric between 1 and 200
      and (_value ->> 'max_pages')::numeric = round((_value ->> 'max_pages')::numeric)
      and jsonb_typeof(_value -> 'max_chars') = 'number'
      and (_value ->> 'max_chars')::numeric between 1000 and 60000
      and (_value ->> 'max_chars')::numeric = round((_value ->> 'max_chars')::numeric)
      and jsonb_typeof(_value -> 'max_file_mb') = 'number'
      and (_value ->> 'max_file_mb')::numeric between 1 and 10
      and (_value ->> 'max_file_mb')::numeric = round((_value ->> 'max_file_mb')::numeric)
      and jsonb_typeof(_value -> 'attachment_model') = 'string'
      and (_value ->> 'attachment_model') ~ '^[a-z][a-z0-9_]{0,39}$'
      and jsonb_typeof(_value -> 'message_cap_usd') = 'number'
      and (_value ->> 'message_cap_usd')::numeric between 0.005 and 5
      and (
        jsonb_typeof(_value -> 'conversation_day_cap_usd') = 'null'
        or (
          jsonb_typeof(_value -> 'conversation_day_cap_usd') = 'number'
          and (_value ->> 'conversation_day_cap_usd')::numeric between 0.01 and 100
        )
      ),
      false)
  end;
$$;

alter table public.app_settings
  add constraint app_settings_grady_chat_valid
  check (key <> 'grady_chat' or public.valid_grady_chat(value));

-- As in 20261206090000_admin_dashboard.sql, with 'grady_chat'.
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
revoke all on function public.admin_set_app_setting(text, jsonb, text) from public, anon;
grant execute on function public.admin_set_app_setting(text, jsonb, text) to authenticated;

-- -----------------------------------------------------------------------------
-- The plan's answers leave out the summaries
-- -----------------------------------------------------------------------------

-- As in 20261203090000_grady_ai_savings.sql, without 'summary' (31.1: the
-- summaries of a document and of older messages are not answers).
create or replace function public.jarvis_space_calls(_user_id uuid, _space_id uuid, _since timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select count(*)
  from public.ai_usage u
  where u.user_id = _user_id
    and coalesce(u.space_id, u.user_id) = _space_id
    and u.success
    and u.purpose not in ('chat_route', 'model_compare', 'compare_judge', 'summary')
    and u.created_at >= _since;
$$;
revoke all on function public.jarvis_space_calls(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.jarvis_space_calls(uuid, uuid, timestamptz) to service_role;

-- -----------------------------------------------------------------------------
-- What one conversation cost (the per-conversation daily cap)
-- -----------------------------------------------------------------------------

create or replace function public.jarvis_conversation_spend(
  _conversation_id uuid,
  _user_id uuid,
  _since timestamptz
)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(u.cost_usd), 0)
  from public.ai_usage u
  where u.conversation_id = _conversation_id
    and u.user_id = _user_id
    and u.created_at >= _since;
$$;
revoke all on function public.jarvis_conversation_spend(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.jarvis_conversation_spend(uuid, uuid, timestamptz) to service_role;

-- -----------------------------------------------------------------------------
-- Chat messages in the administration
-- -----------------------------------------------------------------------------

-- One chat message = every call made for it: the rounds of the tools loop,
-- the routing call and the summaries (ai_usage.message_id). Rows from before
-- 31.1 have no message id: their calls of one conversation within the same
-- two minutes count as one message. With _user_id only that account (internal
-- or not), otherwise the metric users of the period.
create or replace function public.admin_chat_message_costs(
  _from date,
  _to date,
  _tz text default 'Europe/Prague',
  _user_id uuid default null,
  _include_internal boolean default false
)
returns table (
  messages bigint,
  with_files bigint,
  avg_usd numeric,
  avg_with_files_usd numeric,
  max_usd numeric,
  max_message_id text,
  max_user_id uuid,
  max_at timestamptz,
  input_tokens bigint,
  cache_read_tokens bigint,
  cache_write_tokens bigint
)
language plpgsql
stable
set search_path = ''
as $$
declare
  _users uuid[];
  _start timestamptz := public.metric_day_start(_from, _tz);
  _end timestamptz := public.metric_day_start(_to + 1, _tz);
begin
  perform public.metric_check_range(_from, _to);
  if _user_id is null then
    _users := public.metric_users(_tz, _include_internal, '{}');
  else
    _users := array[_user_id];
  end if;

  return query
  with calls as (
    select u.*,
      coalesce(
        u.message_id::text,
        coalesce(u.conversation_id::text, u.user_id::text) || ':'
          || floor(extract(epoch from u.created_at) / 120)::bigint::text
      ) as message_key,
      (u.message_id is not null and exists (
        select 1 from public.attachments a
        where a.entity_type = 'jarvis_message' and a.entity_id = u.message_id
      )) as has_files
    from public.ai_usage u
    where u.user_id = any(_users)
      and u.created_at >= _start and u.created_at < _end
      and (u.purpose in ('chat', 'chat_route') or (u.purpose = 'summary' and u.message_id is not null))
  ),
  per_message as (
    select c.message_key, min(c.user_id::text)::uuid as user_id, min(c.created_at) as at,
      sum(c.cost_usd) as cost_usd,
      bool_or(c.purpose = 'chat') as answered,
      bool_or(c.has_files) as has_files
    from calls c
    group by c.message_key
  ),
  answered as (select * from per_message p where p.answered),
  costliest as (select * from answered a order by a.cost_usd desc limit 1)
  select
    (select count(*) from answered),
    (select count(*) from answered a where a.has_files),
    (select avg(a.cost_usd) from answered a),
    (select avg(a.cost_usd) from answered a where a.has_files),
    (select k.cost_usd from costliest k),
    (select k.message_key from costliest k),
    (select k.user_id from costliest k),
    (select k.at from costliest k),
    (select coalesce(sum(c.input_tokens), 0)::bigint from calls c),
    (select coalesce(sum(c.cache_read_tokens), 0)::bigint from calls c),
    (select coalesce(sum(c.cache_write_tokens), 0)::bigint from calls c);
end;
$$;
revoke all on function public.admin_chat_message_costs(date, date, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_chat_message_costs(date, date, text, uuid, boolean) to service_role;

-- The costliest calls of the period with their tokens: what made them cost.
create or replace function public.admin_ai_top_calls(
  _from date,
  _to date,
  _tz text default 'Europe/Prague',
  _user_id uuid default null,
  _limit integer default 10,
  _include_internal boolean default false
)
returns table (
  id uuid,
  created_at timestamptz,
  user_id uuid,
  purpose text,
  model text,
  input_tokens integer,
  cache_read_tokens integer,
  cache_write_tokens integer,
  output_tokens integer,
  cost_usd numeric,
  message_id uuid,
  conversation_id uuid,
  has_files boolean
)
language plpgsql
stable
set search_path = ''
as $$
declare
  _users uuid[];
  _start timestamptz := public.metric_day_start(_from, _tz);
  _end timestamptz := public.metric_day_start(_to + 1, _tz);
begin
  perform public.metric_check_range(_from, _to);
  if _user_id is null then
    _users := public.metric_users(_tz, _include_internal, '{}');
  else
    _users := array[_user_id];
  end if;

  return query
  select u.id, u.created_at, u.user_id, u.purpose, u.model,
    u.input_tokens, u.cache_read_tokens, u.cache_write_tokens, u.output_tokens,
    u.cost_usd, u.message_id, u.conversation_id,
    exists (
      select 1 from public.attachments a
      where u.message_id is not null and a.entity_type = 'jarvis_message' and a.entity_id = u.message_id
    )
  from public.ai_usage u
  where u.user_id = any(_users)
    and u.created_at >= _start and u.created_at < _end
  order by u.cost_usd desc, u.created_at desc
  limit least(greatest(coalesce(_limit, 10), 1), 50);
end;
$$;
revoke all on function public.admin_ai_top_calls(date, date, text, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.admin_ai_top_calls(date, date, text, uuid, integer, boolean) to service_role;

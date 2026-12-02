-- =============================================================================
-- 33.1 Quick entries in a deal's history
--   What the people of a company write down about a deal (what came out of a
--   meeting, what the client said on the phone, anything) lives where the
--   history of contacts and deals always lived: contact_activities. No second
--   store; add_deal_history_entry (Grady, MCP) writes the same rows.
--   * An entry of a deal may now go without a contact (contact_id null, the
--     deal's own entry; a deal without contacts has a history too). Every row
--     still belongs to a contact or a deal (contact_activities_target).
--   * Who sees the deal sees its entries; who may update the deal writes them
--     (deal_entry_visible / deal_entry_writable, by the deal's own rules:
--     section, "all" or "only their own", the stages of 32.1). An entry with
--     a contact is also seen through the contact, as before.
--   * Only its author or the owner of the space changes or deletes an entry
--     of a deal (restrictive); a change stamps edited_at ("upraveno").
--     Deleting from the app keeps it in the trash (trash_items 'deal_entry',
--     written by the server).
--   * Files of an entry: private bucket deal-entry-files/<space>/<deal>/<id>/<name>,
--     read by who sees the deal, uploaded by who may write into it; the list
--     on the row (attachments) is checked here, the bytes by the server.
--     Files of no entry are removed after a day by the chat-attachments cron.
--   * @mention of a colleague in an entry: account_notifications
--     'deal_mention' with the deal (written by the database only).
--   * The company's activity log says "wrote a call / meeting / note to a
--     deal" (logged_<type> on the deal, counted in the daily sums like the
--     contact's); the search (⌘K) finds
--     a deal by the text of its entries; a contact's history shows the
--     entries of its deals (contact_history()).
-- Additive: one column made optional, new columns with defaults, functions,
-- policies and constraints replaced with new definitions, a bucket.
-- =============================================================================

-- search_matches (section 8) sets pg_trgm.word_similarity_threshold; a push
-- session may set it only once the pg_trgm library is loaded.
select extensions.similarity('', '');

-- -----------------------------------------------------------------------------
-- 1. The row of an entry
-- -----------------------------------------------------------------------------

alter table public.contact_activities alter column contact_id drop not null;

alter table public.contact_activities
  add column if not exists edited_at timestamptz,
  add column if not exists attachments jsonb not null default '[]'::jsonb;

/** The files of an entry: up to five, each with its path, name, size and type. */
create or replace function public.deal_entry_attachments_valid(_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(_value) = 'array'
    and jsonb_array_length(_value) <= 5
    and not exists (
      select 1 from jsonb_array_elements(_value) f
      where jsonb_typeof(f) <> 'object'
        or jsonb_typeof(f -> 'path') <> 'string'
        or jsonb_typeof(f -> 'name') <> 'string'
        or jsonb_typeof(f -> 'size') <> 'number'
        or jsonb_typeof(f -> 'type') <> 'string'
        or char_length(f ->> 'path') not between 1 and 400
        or char_length(f ->> 'name') not between 1 and 200
        or char_length(f ->> 'type') not between 1 and 120
        or (f ->> 'size')::numeric not between 1 and 10485760
    ),
    false
  );
$$;

alter table public.contact_activities drop constraint if exists contact_activities_target;
alter table public.contact_activities add constraint contact_activities_target
  check (contact_id is not null or deal_id is not null);
alter table public.contact_activities drop constraint if exists contact_activities_attachments_valid;
alter table public.contact_activities add constraint contact_activities_attachments_valid
  check (public.deal_entry_attachments_valid(attachments));

-- The history of one deal, newest first (the timeline and its search).
create index if not exists contact_activities_deal_occurred_idx
  on public.contact_activities (deal_id, occurred_at desc) where deal_id is not null;

-- -----------------------------------------------------------------------------
-- 2. Who sees and who writes an entry of a deal: the deal's own rules
-- -----------------------------------------------------------------------------

/** Whether the signed-in account sees the deal (not in the trash). */
create or replace function public.deal_entry_visible(_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _deal is not null and exists (
    select 1 from public.deals d
    where d.id = _deal
      and d.deleted_at is null
      and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
  );
$$;
revoke execute on function public.deal_entry_visible(uuid) from public, anon;
grant execute on function public.deal_entry_visible(uuid) to authenticated, service_role;

/** Whether the signed-in account may write into the deal's history: sees it and may update it. */
create or replace function public.deal_entry_writable(_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _deal is not null and exists (
    select 1 from public.deals d
    where d.id = _deal
      and d.deleted_at is null
      and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
      and (
        d.user_id = auth.uid()
        or d.user_id = any (public.permitted_spaces('pipeline', 'update'))
      )
  );
$$;
revoke execute on function public.deal_entry_writable(uuid) from public, anon;
grant execute on function public.deal_entry_writable(uuid) to authenticated, service_role;

-- Read: an entry of a deal for who sees the deal (besides the contact's rules).
drop policy if exists contact_activities_deal_select on public.contact_activities;
create policy contact_activities_deal_select on public.contact_activities
  for select to authenticated
  using (deal_id is not null and public.deal_entry_visible(deal_id));

-- An entry of a deal alone (no contact) only for who sees the deal: the
-- contacts' rules of the space do not open it.
drop policy if exists contact_activities_deal_only_select on public.contact_activities;
create policy contact_activities_deal_only_select on public.contact_activities
  as restrictive for select to authenticated
  using (contact_id is not null or public.deal_entry_visible(deal_id));

-- The contact's scope (32.1) and its trash keep hiding its history, except
-- what is a deal's history the account sees.
drop policy if exists contact_activities_scope_select on public.contact_activities;
create policy contact_activities_scope_select on public.contact_activities
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_contact_spaces())::uuid[]))
    or public.contact_in_scope(contact_id, null, (select public.scope_contact_tables()))
    or (deal_id is not null and public.deal_entry_visible(deal_id))
  );
drop policy if exists "contact_activities_not_trashed" on public.contact_activities;
create policy "contact_activities_not_trashed" on public.contact_activities
  as restrictive for select to authenticated
  using (
    not public.contact_trashed(contact_id)
    or (deal_id is not null and public.deal_entry_visible(deal_id))
  );

-- Write: who may update the deal writes into its history.
drop policy if exists contact_activities_deal_insert on public.contact_activities;
create policy contact_activities_deal_insert on public.contact_activities
  for insert to authenticated
  with check (deal_id is not null and public.deal_entry_writable(deal_id));
drop policy if exists contact_activities_deal_update on public.contact_activities;
create policy contact_activities_deal_update on public.contact_activities
  for update to authenticated
  using (deal_id is not null and public.deal_entry_writable(deal_id))
  with check (deal_id is not null and public.deal_entry_writable(deal_id));
drop policy if exists contact_activities_deal_delete on public.contact_activities;
create policy contact_activities_deal_delete on public.contact_activities
  for delete to authenticated
  using (deal_id is not null and public.deal_entry_writable(deal_id));

-- Nothing is written into the history of a deal the account does not see.
drop policy if exists contact_activities_deal_insert_seen on public.contact_activities;
create policy contact_activities_deal_insert_seen on public.contact_activities
  as restrictive for insert to authenticated
  with check (deal_id is null or public.deal_entry_visible(deal_id));

-- An entry of a deal is changed and deleted only by its author or the owner.
drop policy if exists contact_activities_deal_author_update on public.contact_activities;
create policy contact_activities_deal_author_update on public.contact_activities
  as restrictive for update to authenticated
  using (deal_id is null or actor_id = (select auth.uid()) or user_id = (select auth.uid()));
drop policy if exists contact_activities_deal_author_delete on public.contact_activities;
create policy contact_activities_deal_author_delete on public.contact_activities
  as restrictive for delete to authenticated
  using (deal_id is null or actor_id = (select auth.uid()) or user_id = (select auth.uid()));

-- The client writes only what an entry is: never who wrote it (stamp_actor),
-- never edited_at, never another deal; files only from the deal's folder.
create or replace function public.contact_activities_entry_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _prefix text;
begin
  if not public.is_client_request() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.edited_at := null;
  else
    if new.deal_id is distinct from old.deal_id then
      raise exception 'deal_entry_moved' using errcode = '42501';
    end if;
    if new.content is distinct from old.content
      or new.type is distinct from old.type
      or new.occurred_at is distinct from old.occurred_at
      or new.attachments is distinct from old.attachments
    then
      new.edited_at := now();
      new.updated_at := now();
    else
      new.edited_at := old.edited_at;
    end if;
  end if;
  if new.deal_id is not null
    and new.occurred_at > now() + interval '5 minutes'
    and (tg_op = 'INSERT' or new.occurred_at is distinct from old.occurred_at)
  then
    raise exception 'occurred_in_future' using errcode = '22023';
  end if;
  if (tg_op = 'INSERT' or new.attachments is distinct from old.attachments)
    and jsonb_array_length(new.attachments) > 0
  then
    _prefix := new.user_id::text || '/' || coalesce(new.deal_id::text, '-') || '/';
    if new.deal_id is null or exists (
      select 1 from jsonb_array_elements(new.attachments) f
      where left(f ->> 'path', char_length(_prefix)) <> _prefix
        or (f ->> 'path') like '%..%'
        or array_length(string_to_array(f ->> 'path', '/'), 1) <> 4
    ) then
      raise exception 'deal_entry_attachments_invalid' using errcode = '23514';
    end if;
  end if;
  if new.contact_id is null
    and nullif(btrim(coalesce(new.content, '')), '') is null
    and jsonb_array_length(new.attachments) = 0
  then
    raise exception 'deal_entry_empty' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.contact_activities_entry_guard() from public, anon, authenticated;

drop trigger if exists contact_activities_entry_guard on public.contact_activities;
create trigger contact_activities_entry_guard
  before insert or update on public.contact_activities
  for each row execute function public.contact_activities_entry_guard();

-- A deal deleted for good takes its own entries with it (the ones with a
-- contact stay with the contact, as before: deal_id is set to null).
create or replace function public.deals_drop_own_entries()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.contact_activities a where a.deal_id = old.id and a.contact_id is null;
  return old;
end;
$$;
revoke execute on function public.deals_drop_own_entries() from public, anon, authenticated;

drop trigger if exists deals_drop_own_entries on public.deals;
create trigger deals_drop_own_entries
  before delete on public.deals
  for each row execute function public.deals_drop_own_entries();

-- A call written to a deal without a contact pays no reward of a call (the
-- rewards of 29.x count calls with a contact, the recount too).
create or replace function public.reward_on_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _worker uuid;
begin
  if tg_op = 'DELETE' then
    if old.type = 'call' then
      perform public.reward_undo_source('activity', old.id, false);
    end if;
    return null;
  end if;
  if new.type <> 'call' or new.actor_id is null or new.contact_id is null then
    return null;
  end if;
  _worker := public.reward_worker_of(new.user_id, new.actor_id);
  if _worker is null then
    return null;
  end if;
  perform public.reward_fire(
    _worker,
    public.reward_contact_facts(new.contact_id) || jsonb_build_object(
      'event', 'call.logged', 'did', true, 'on_record', true, 'subject_id', new.contact_id),
    'activity', new.id, coalesce(new.occurred_at, new.created_at), 'add');
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. A contact's history: its own rows and the entries of its deals
-- -----------------------------------------------------------------------------

create or replace function public.contact_history(_contact uuid)
returns setof public.contact_activities
language sql
stable
security invoker
set search_path = ''
as $$
  select a.* from public.contact_activities a where a.contact_id = _contact
  union all
  select a.* from public.contact_activities a
  where a.contact_id is null
    and a.deal_id in (select dc.deal_id from public.deal_contacts dc where dc.contact_id = _contact);
$$;
revoke execute on function public.contact_history(uuid) from public, anon;
grant execute on function public.contact_history(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Activity in the company: "wrote a call to the deal …"
-- -----------------------------------------------------------------------------

create or replace function public.activity_contact_activities()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _contact public.contacts;
  _deal public.deals;
begin
  if new.type::text not in ('call', 'email', 'meeting', 'sms', 'note', 'other') then
    return new;
  end if;
  -- Written into a deal's history (from the deal, a card, a contact, Grady).
  if new.deal_id is not null then
    select * into _deal from public.deals where id = new.deal_id;
    if _deal.id is null or _deal.is_demo then
      return new;
    end if;
    perform public.activity_add(new.user_id, 'logged_' || new.type::text, 'deal', new.deal_id,
      jsonb_build_object('title', public.activity_title(_deal.title)));
    return new;
  end if;
  select * into _contact from public.contacts where id = new.contact_id;
  if _contact.id is null or _contact.is_demo then
    return new;
  end if;
  perform public.activity_add(new.user_id,
    'logged_' || case when new.type::text = 'other' then 'note' else new.type::text end,
    'contact', new.contact_id,
    jsonb_build_object('title', public.activity_contact_name(_contact)));
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. @mentions: the colleague hears about it in the bell
-- -----------------------------------------------------------------------------

alter table public.account_notifications
  add column if not exists deal_id uuid references public.deals (id) on delete cascade;
create index if not exists account_notifications_deal_idx
  on public.account_notifications (deal_id) where deal_id is not null;

alter table public.account_notifications drop constraint account_notifications_kind_check;
alter table public.account_notifications add constraint account_notifications_kind_check
  check (kind in (
    'invite_accepted', 'invite_declined', 'worker_left', 'invite_requested',
    'note_shared', 'notes_transferred',
    'calendar_shared', 'calendar_share_requested', 'calendar_share_approved',
    'calendar_share_declined', 'calendar_invite', 'booking_scheduled',
    'access_requested', 'access_granted',
    'deal_mention'
  ));

/** The accounts an entry mentions ("<@user id>"), once each, at most ten. */
create or replace function public.deal_entry_mentions(_text text)
returns uuid[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array(
    select distinct lower(m[1])::uuid
    from regexp_matches(
      coalesce(_text, ''),
      '<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>',
      'g'
    ) as m
    limit 10
  ), '{}'::uuid[]);
$$;

/**
 * Who is newly mentioned in an entry of a deal hears about it: the owner of
 * the space or its active workers, never the writer. Nothing for samples of
 * the tutorial or writes without a signed-in user.
 */
create or replace function public.deal_entry_notify_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _before uuid[] := '{}'::uuid[];
  _person uuid;
begin
  if _uid is null or new.deal_id is null then
    return null;
  end if;
  if exists (select 1 from public.deals d where d.id = new.deal_id and d.is_demo) then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    _before := public.deal_entry_mentions(old.content);
  end if;
  foreach _person in array public.deal_entry_mentions(new.content) loop
    continue when _person = _uid or _person = any (_before);
    if _person = new.user_id or exists (
      select 1 from public.memberships m
      where m.space_id = new.user_id and m.user_id = _person
        and m.role = 'worker' and m.status = 'active'
    ) then
      insert into public.account_notifications (user_id, kind, space_id, actor_id, deal_id)
      values (_person, 'deal_mention', new.user_id, _uid, new.deal_id);
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.deal_entry_notify_mentions() from public, anon, authenticated;

drop trigger if exists contact_activities_mentions on public.contact_activities;
create trigger contact_activities_mentions
  after insert or update of content on public.contact_activities
  for each row execute function public.deal_entry_notify_mentions();

/** Who mentioned the account and the deal's name, while the account sees the deal. */
create or replace function public.deal_notification_labels(_ids uuid[])
returns table (id uuid, actor_name text, deal_title text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id,
    case when a.actor_id is null or a.space_id is null then null
      else public.space_person_name(a.space_id, a.actor_id) end,
    case when d.id is not null and d.deleted_at is null
        and public.scope_deal_visible(d.id, d.user_id, d.assignee_id, d.stage_id)
      then d.title end
  from public.account_notifications a
  left join public.deals d on d.id = a.deal_id
  where a.id = any (_ids[1:50]) and a.user_id = auth.uid() and a.kind = 'deal_mention';
$$;
revoke execute on function public.deal_notification_labels(uuid[]) from public, anon;
grant execute on function public.deal_notification_labels(uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Files of an entry
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deal-entry-files', 'deal-entry-files', false, 10485760, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'application/zip',
  'text/plain',
  'text/csv'
])
on conflict (id) do nothing;

/** The deal of a file path <space>/<deal>/<id>/<name>, when the space is the deal's. */
create or replace function public.deal_entry_file_deal(_path text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.deals d
  where array_length(string_to_array(coalesce(_path, ''), '/'), 1) = 4
    and split_part(_path, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and d.id = split_part(_path, '/', 2)::uuid
    and d.user_id::text = split_part(_path, '/', 1)
    and _path not like '%..%';
$$;
revoke execute on function public.deal_entry_file_deal(text) from public, anon;
grant execute on function public.deal_entry_file_deal(text) to authenticated, service_role;

drop policy if exists "deal_entry_files_select" on storage.objects;
create policy "deal_entry_files_select" on storage.objects for select to authenticated
  using (
    bucket_id = 'deal-entry-files'
    and public.deal_entry_visible(public.deal_entry_file_deal(name))
  );
drop policy if exists "deal_entry_files_insert" on storage.objects;
create policy "deal_entry_files_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'deal-entry-files'
    and public.deal_entry_writable(public.deal_entry_file_deal(name))
  );
-- Only one's own upload is taken back (a file removed before the entry was saved).
drop policy if exists "deal_entry_files_delete" on storage.objects;
create policy "deal_entry_files_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'deal-entry-files'
    and owner = auth.uid()
    and public.deal_entry_writable(public.deal_entry_file_deal(name))
  );

/**
 * Files of no entry for the daily cron: uploads never saved and files of
 * entries deleted for good (an entry in the trash keeps its files), older
 * than a day. Service role only.
 */
create or replace function public.deal_entry_orphan_files(_limit integer default 200)
returns table (path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'deal-entry-files'
      and o.created_at < now() - interval '1 day'
      and not exists (
        select 1 from public.contact_activities a
        where a.deal_id = public.deal_entry_file_deal(o.name)
          and a.attachments @> jsonb_build_array(jsonb_build_object('path', o.name))
      )
      and not exists (
        select 1 from public.trash_items t
        where t.kind = 'deal_entry' and t.restored_at is null
          and t.records::text like '%' || replace(o.name, '%', '') || '%'
      )
    limit greatest(_limit, 0);
end;
$$;
revoke execute on function public.deal_entry_orphan_files(integer) from public, anon, authenticated;
grant execute on function public.deal_entry_orphan_files(integer) to service_role;

-- -----------------------------------------------------------------------------
-- 7. The trash: an entry deleted in the app waits there
-- -----------------------------------------------------------------------------

alter table public.trash_items drop constraint if exists trash_items_kind_check;
alter table public.trash_items add constraint trash_items_kind_check check (kind in (
  'deal', 'contact', 'crm_task', 'task', 'event', 'transaction', 'recurring_payment',
  'deal_entry'));

-- -----------------------------------------------------------------------------
-- 8. Search (⌘K): a deal is found by the text of its entries
--    Body as in 20261226091000_k32_worker_scope_reach.sql, plus one source of
--    deal hits: the deal's own entries, ranked below its title.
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
    when 'milestone' then public.has_section_access(_uid, 'milestones', 'view')
    when 'task' then public.has_section_access(_uid, 'milestones', 'view')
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
    select w.id, public.search_rank(_q, w.name, public.search_doc(w.name, w.job_title)) as r
    from public.workers w
    where w.owner_id = _uid
      and (
        public.search_doc(w.name, w.job_title) like '%' || _q || '%'
        or _q operator(extensions.<%) public.search_doc(w.name, w.job_title)
      )
    order by r desc, w.updated_at desc
    limit _lim;
  end if;
end;
$function$
;

revoke execute on function public.search_matches(text, text, text[], text, integer) from public, anon;
grant execute on function public.search_matches(text, text, text[], text, integer) to authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 10. Grady after a meeting of a deal: "Zapsat, jak to dopadlo?"
--     A rule suggestion of its own (dealMeetingOutcome), switchable in the
--     administration like the others.
-- -----------------------------------------------------------------------------

alter table public.jarvis_suggestions drop constraint jarvis_suggestions_type_check;
alter table public.jarvis_suggestions add constraint jarvis_suggestions_type_check check (type in (
  'dealWon', 'followUps', 'stalledDeal', 'overdueTask', 'milestoneReady', 'overdueInvoice',
  'overdueCrmTask', 'workerInvite', 'cashLow', 'bookingPending', 'bookingNew', 'taskCompleted',
  'calendarShareRequest', 'dealMeetingOutcome', 'insight', 'pathReady', 'briefing', 'question'
));

create or replace function public.valid_jarvis_rules(_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(_value) is distinct from 'object' then false
    when jsonb_typeof(_value -> 'suggestion_types') is distinct from 'object' then false
    else coalesce(
      (select count(*) = 7 and bool_and(k in (
         'suggestion_types', 'questions', 'min_gap_hours', 'questions_per_week',
         'suggestion_fresh_days', 'page_settle_seconds', 'instructions'))
       from jsonb_object_keys(_value) as k)
      and (select coalesce(bool_and(
             t.key in ('insight', 'stalledDeal', 'overdueTask', 'overdueInvoice',
                       'overdueCrmTask', 'milestoneReady', 'followUps', 'pathReady', 'workerInvite', 'cashLow',
                       'bookingPending', 'bookingNew', 'calendarShareRequest', 'dealMeetingOutcome')
             and jsonb_typeof(t.value) = 'boolean'), true)
           from jsonb_each(_value -> 'suggestion_types') as t)
      and jsonb_typeof(_value -> 'questions') = 'boolean'
      and jsonb_typeof(_value -> 'min_gap_hours') = 'number'
      and jsonb_typeof(_value -> 'questions_per_week') = 'number'
      and jsonb_typeof(_value -> 'suggestion_fresh_days') = 'number'
      and jsonb_typeof(_value -> 'page_settle_seconds') = 'number'
      and (_value ->> 'min_gap_hours')::numeric between 2 and 72
      and (_value ->> 'min_gap_hours')::numeric = trunc((_value ->> 'min_gap_hours')::numeric)
      and (_value ->> 'questions_per_week')::numeric between 0 and 7
      and (_value ->> 'questions_per_week')::numeric = trunc((_value ->> 'questions_per_week')::numeric)
      and (_value ->> 'suggestion_fresh_days')::numeric between 1 and 30
      and (_value ->> 'suggestion_fresh_days')::numeric = trunc((_value ->> 'suggestion_fresh_days')::numeric)
      and (_value ->> 'page_settle_seconds')::numeric between 10 and 600
      and (_value ->> 'page_settle_seconds')::numeric = trunc((_value ->> 'page_settle_seconds')::numeric)
      and jsonb_typeof(_value -> 'instructions') = 'string'
      and char_length(_value ->> 'instructions') <= 2000,
      false
    )
  end;
$$;
-- -----------------------------------------------------------------------------
-- 9. Analytics: the events of the quick entry
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('deal_entry_created', 'pipeline', true),
  ('deal_entry_updated', 'pipeline', true),
  ('deal_entry_deleted', 'pipeline', true)
on conflict (event) do nothing;

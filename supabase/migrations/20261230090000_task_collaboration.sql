-- =============================================================================
-- Comments, files, links, relays and notifications of tasks (step 34.2)
--
-- One layer for all three kinds of tasks, addressed by kind + id:
--   'milestone'  public.tasks          (a task of a milestone)
--   'crm'        public.crm_tasks      (a sales task)
--   'owner'      public.worker_tasks   (a task the owner gave a worker)
--
--   * task_comments: the thread under a task. The author writes, edits and
--     deletes (softly) their own; "<@user id>" mentions a colleague, which the
--     database reads into `mentions`. A comment can ask for work
--     ("needs_action"); whoever works on the task (or the author, the owner of
--     the space, someone who edits the task) marks it resolved through
--     task_comment_resolve(). Who sees the task sees its thread
--     (task_visible(), the caller's own row level security on the task).
--   * task_attachments: files in the private bucket task-files at
--     <space>/<kind>/<task>/<id>/<name> (25 MB), uploaded by the browser under
--     the bucket's policies, listed here; task_links: https addresses with a
--     kind the database reads from the host (Google Drive / Docs, YouTube,
--     Figma, Canva, Dropbox, web). Gradus never downloads what a link points
--     at. Both may belong to a comment.
--   * task_dependencies: "when this one is done, that one may start"
--     (blocker -> blocked) between milestone and sales tasks of one space,
--     across milestones, without cycles; only through task_dependency_set()
--     and task_dependency_remove(). A task with an open blocker can not be
--     ticked off (task_blocked).
--   * task_reads: when the account last opened a task (the dot "new since
--     your last visit").
--   * Notifications in the bell (account_notifications) for assignment, a new
--     comment (assignee, assigner and everybody of the thread), a mention, a
--     change of the due date, a comment that needs work and its resolution,
--     a relay that opens or closes again, and from the daily cron the day
--     before the due date and after it. Never about one's own step. The
--     e-mail of each waits in email_state = 'pending' for the server, which
--     sends it at once, in the morning digest or not at all, as the person
--     chose (user_settings.task_email_mentions / task_email_other).
--   * Where a record came from: created_via (app | grady | mcp) and the name
--     of the connected client, stamped by the database on insert from the
--     header the server's own clients send (x-gradus-via, x-gradus-mcp-grant)
--     and never changed afterwards, on tasks of all kinds, notes, contacts,
--     deals, calendar events and the entries of a deal's history.
--
-- Additive only: new tables, columns with defaults or null, new functions,
-- a replaced check constraint and new triggers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Where a record came from
-- -----------------------------------------------------------------------------

/** How the current request was made and, through MCP, the client's name. */
create or replace function public.record_origin()
returns table (via text, client text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _via text := public.activity_via();
  _grant uuid;
  _client text;
begin
  if _via = 'mcp' then
    _grant := public.activity_mcp_grant();
    if _grant is not null then
      select left(g.client_name, 120) into _client from public.mcp_grants g where g.id = _grant;
    end if;
  end if;
  return query select _via, _client;
end;
$$;
revoke execute on function public.record_origin() from public, anon;
grant execute on function public.record_origin() to authenticated, service_role;

/**
 * Stamps created_via / created_via_client on insert and keeps them for good.
 * A signed-in request gets its own origin; the server (no user) may carry
 * the values of a row it restores. SECURITY DEFINER so no writer (a booking
 * guest's server step, a trigger of another table) needs any grant for it.
 */
create or replace function public.stamp_created_via()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _origin record;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null or new.created_via is null then
      select * into _origin from public.record_origin();
      new.created_via := coalesce(_origin.via, 'app');
      new.created_via_client := case when _origin.via = 'mcp' then _origin.client end;
    elsif new.created_via <> 'mcp' then
      new.created_via_client := null;
    end if;
  else
    new.created_via := old.created_via;
    new.created_via_client := old.created_via_client;
  end if;
  return new;
end;
$$;
revoke execute on function public.stamp_created_via() from public, anon, authenticated;

do $$
declare
  _table text;
begin
  foreach _table in array array[
    'tasks', 'crm_tasks', 'worker_tasks', 'notes', 'contacts', 'deals',
    'calendar_events', 'contact_activities'
  ] loop
    execute format(
      'alter table public.%I
         add column if not exists created_via text not null default ''app'',
         add column if not exists created_via_client text',
      _table);
    execute format(
      'alter table public.%I add constraint %I check (created_via in (''app'', ''grady'', ''mcp''))',
      _table, _table || '_created_via_check');
    execute format(
      'alter table public.%I add constraint %I
         check (created_via_client is null or char_length(created_via_client) between 1 and 120)',
      _table, _table || '_created_via_client_check');
    execute format(
      'create trigger %I before insert or update on public.%I
         for each row execute function public.stamp_created_via()',
      _table || '_stamp_created_via', _table);
  end loop;
end;
$$;

create index crm_tasks_created_via_idx on public.crm_tasks (user_id, created_via)
  where created_via <> 'app';

-- -----------------------------------------------------------------------------
-- 2. A task by kind + id
-- -----------------------------------------------------------------------------

/** Whether a value names a kind of task the layer knows. */
create or replace function public.task_kind_ok(_kind text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select _kind in ('milestone', 'crm', 'owner');
$$;

/**
 * The space of a task: for the server, or for a member of that space (a
 * client learns nothing about tasks of other companies).
 */
create or replace function public.task_space(_kind text, _id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space uuid;
begin
  if _kind = 'milestone' then
    select t.user_id into _space from public.tasks t where t.id = _id;
  elsif _kind = 'crm' then
    select t.user_id into _space from public.crm_tasks t where t.id = _id;
  elsif _kind = 'owner' then
    select t.owner_id into _space from public.worker_tasks t where t.id = _id;
  end if;
  if _space is null then
    return null;
  end if;
  if auth.uid() is not null and not public.is_space_member(_space) then
    return null;
  end if;
  return _space;
end;
$$;
revoke execute on function public.task_space(text, uuid) from public, anon;
grant execute on function public.task_space(text, uuid) to authenticated, service_role;

/**
 * Whether the caller sees the task: its own row level security on the
 * task's table decides (SECURITY INVOKER on purpose; for the policies of the
 * layer). Inside a SECURITY DEFINER function it is always true: use
 * task_visible_to() there.
 */
create or replace function public.task_visible(_kind text, _id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case _kind
    when 'milestone' then exists (select 1 from public.tasks t where t.id = _id)
    when 'crm' then exists (select 1 from public.crm_tasks t where t.id = _id)
    when 'owner' then exists (select 1 from public.worker_tasks t where t.id = _id)
    else false
  end;
$$;
revoke execute on function public.task_visible(text, uuid) from public, anon;
grant execute on function public.task_visible(text, uuid) to authenticated, service_role;

/**
 * Whether an account sees a task, for the notifications (who of the company
 * hears about it, whom a mention reaches): the same rules as the tasks' own
 * policies. A sales task is checked with the account's rights by running the
 * policy's functions as that account for a moment. Internal.
 */
create or replace function public.task_visible_to(_kind text, _id uuid, _user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _deal uuid;
  _contact uuid;
  _assignee uuid;
  _milestone uuid;
  _before text;
  _ok boolean := false;
begin
  if _user is null or _id is null then
    return false;
  end if;
  if _kind = 'milestone' then
    select t.user_id, t.milestone_id into _space, _milestone from public.tasks t where t.id = _id;
    if _space is null then
      return false;
    end if;
    return _space = _user
      or exists (select 1 from public.milestone_reach_of(_user) r where r.milestone_id = _milestone)
      or exists (select 1 from public.task_assigned_of(_user) r where r.task_id = _id);
  elsif _kind = 'owner' then
    return exists (
      select 1 from public.worker_tasks t
      where t.id = _id
        and (
          t.owner_id = _user
          or exists (
            select 1 from public.workers w
            where w.id = t.worker_id and w.owner_id = t.owner_id
              and w.user_id = _user and w.status = 'active'
          )
        )
    );
  elsif _kind = 'crm' then
    select t.user_id, t.deal_id, t.contact_id, t.assignee_id
      into _space, _deal, _contact, _assignee
    from public.crm_tasks t where t.id = _id;
    if _space is null then
      return false;
    end if;
    -- As the trash's restrictive policy on sales tasks.
    if not (
      (_deal is null and _contact is null)
      or (_deal is not null and not public.deal_trashed(_deal))
      or (_contact is not null and not public.contact_trashed(_contact))
    ) then
      return false;
    end if;
    if _space = _user then
      return true;
    end if;
    if not public.space_member_of(_space, _user) then
      return false;
    end if;
    if _assignee = _user then
      return true;
    end if;
    -- The rights of the company are functions of the signed-in account: ask
    -- them as _user, then give the request its own account back.
    _before := current_setting('request.jwt.claim.sub', true);
    perform set_config('request.jwt.claim.sub', _user::text, true);
    begin
      _ok := _space = any (public.permitted_spaces('tasks', 'view_all'))
        and public.crm_task_target_visible(_space, _deal, _contact);
    exception when others then
      _ok := false;
    end;
    perform set_config('request.jwt.claim.sub', coalesce(_before, ''), true);
    return coalesce(_ok, false);
  end if;
  return false;
end;
$$;
revoke execute on function public.task_visible_to(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.task_visible_to(text, uuid, uuid) to service_role;

/**
 * What the notifications need of a task: its space, title, who works on it,
 * who gave it (the assigner; for a sales task its author), whether it is
 * done and whether it is a sample of the tutorial. Internal.
 */
create or replace function public.task_facts(_kind text, _id uuid)
returns table (space_id uuid, title text, assignee uuid, giver uuid, done boolean, demo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select t.user_id, t.title, t.assignee_id, t.assigned_by, t.status = 'done', t.is_demo
  from public.tasks t where _kind = 'milestone' and t.id = _id
  union all
  select t.user_id, t.title, t.assignee_id, t.created_by, t.status = 'done', t.is_demo
  from public.crm_tasks t where _kind = 'crm' and t.id = _id
  union all
  select t.owner_id, t.title, w.user_id, coalesce(t.assigned_by, t.owner_id), t.status = 'done', false
  from public.worker_tasks t
  left join public.workers w on w.id = t.worker_id and w.owner_id = t.owner_id and w.status = 'active'
  where _kind = 'owner' and t.id = _id;
$$;
revoke execute on function public.task_facts(text, uuid) from public, anon, authenticated;
grant execute on function public.task_facts(text, uuid) to service_role;

/**
 * Whether the signed-in account changes the task itself (not only its
 * status): the owner of the space, an editor of the milestone, for a sales
 * task its assignee or a worker with the right to update tasks.
 */
create or replace function public.task_editable(_kind text, _id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _milestone uuid;
  _assignee uuid;
begin
  if auth.uid() is null then
    return false;
  end if;
  if _kind = 'milestone' then
    select t.user_id, t.milestone_id, t.assignee_id into _space, _milestone, _assignee
    from public.tasks t where t.id = _id;
    return _space is not null
      and (_space = auth.uid() or public.milestone_can_edit(_milestone) or _assignee = auth.uid());
  elsif _kind = 'crm' then
    select t.user_id, t.assignee_id into _space, _assignee from public.crm_tasks t where t.id = _id;
    return _space is not null
      and (
        _space = auth.uid()
        or (public.is_space_member(_space)
            and (_assignee = auth.uid() or public.has_permission(_space, 'tasks', 'update')))
      );
  elsif _kind = 'owner' then
    select t.owner_id into _space from public.worker_tasks t where t.id = _id;
    return _space = auth.uid();
  end if;
  return false;
end;
$$;
revoke execute on function public.task_editable(text, uuid) from public, anon;
grant execute on function public.task_editable(text, uuid) to authenticated, service_role;

/**
 * The people of the task's company who see it, for the @ suggestions of its
 * thread: only for someone who sees the task.
 */
create or replace function public.task_viewers(_kind text, _id uuid)
returns setof uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space uuid := public.task_space(_kind, _id);
  _person uuid;
begin
  if auth.uid() is null or _space is null or not public.task_visible_to(_kind, _id, auth.uid()) then
    return;
  end if;
  for _person in
    select m.user_id from public.memberships m
    where m.space_id = _space and m.status = 'active' and m.role in ('owner', 'worker')
    limit 500
  loop
    if public.task_visible_to(_kind, _id, _person) then
      return next _person;
    end if;
  end loop;
end;
$$;
revoke execute on function public.task_viewers(text, uuid) from public, anon;
grant execute on function public.task_viewers(text, uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Notification preferences and the bell
-- -----------------------------------------------------------------------------

alter table public.user_settings
  add column task_email_mentions text not null default 'instant'
    constraint user_settings_task_email_mentions_check
      check (task_email_mentions in ('instant', 'digest', 'off')),
  add column task_email_other text not null default 'digest'
    constraint user_settings_task_email_other_check
      check (task_email_other in ('instant', 'digest', 'off'));

comment on column public.user_settings.task_email_mentions is
  'E-mail about a mention in a task''s thread: instant | digest (one e-mail in the morning) | off (34.2). The bell always.';
comment on column public.user_settings.task_email_other is
  'E-mail about the rest of the task notifications (assignment, comments, due dates, relays): instant | digest | off (34.2).';

alter table public.account_notifications
  add column task_kind text check (task_kind is null or task_kind in ('milestone', 'crm', 'owner')),
  add column task_id uuid,
  add column comment_id uuid,
  -- The e-mail of a task notification: waits for the server (pending), went
  -- out (sent: at once or in the digest) or will not (skipped).
  add column email_state text check (email_state is null or email_state in ('pending', 'sent', 'skipped')),
  add column emailed_at timestamptz,
  -- One notification of the daily cron per task and date ("due tomorrow").
  add column dedupe_key text check (dedupe_key is null or char_length(dedupe_key) <= 200);

create index account_notifications_task_idx
  on public.account_notifications (user_id, task_kind, task_id) where task_id is not null;
create index account_notifications_email_pending_idx
  on public.account_notifications (actor_id, created_at) where email_state = 'pending';
create index account_notifications_email_user_idx
  on public.account_notifications (user_id, created_at) where email_state = 'pending';
create unique index account_notifications_dedupe_idx
  on public.account_notifications (user_id, dedupe_key) where dedupe_key is not null;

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
    'task_unblocked', 'task_blocked'
  ));

/**
 * One task notification: to an account that sees the task, never to the one
 * who did it, nothing for samples of the tutorial. `_actor` defaults to the
 * signed-in account; the daily cron passes null. Internal.
 */
create or replace function public.task_notify(
  _user uuid,
  _kind text,
  _task_kind text,
  _task_id uuid,
  _comment uuid default null,
  _dedupe text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _actor uuid := auth.uid();
  _facts record;
begin
  if _user is null or _task_id is null or (_actor is not null and _user = _actor) then
    return;
  end if;
  select * into _facts from public.task_facts(_task_kind, _task_id);
  if _facts.space_id is null or coalesce(_facts.demo, false) then
    return;
  end if;
  if not public.task_visible_to(_task_kind, _task_id, _user) then
    return;
  end if;
  insert into public.account_notifications (
    user_id, kind, space_id, actor_id, task_kind, task_id, comment_id, email_state, dedupe_key)
  values (
    _user, _kind, _facts.space_id, _actor, _task_kind, _task_id, _comment, 'pending', _dedupe)
  on conflict do nothing;
end;
$$;
revoke execute on function public.task_notify(uuid, text, text, uuid, uuid, text) from public, anon, authenticated;

/** Who did it, the task's title and (a task of a milestone) its milestone, while the account sees the task (the bell). */
create or replace function public.task_notification_labels(_ids uuid[])
returns table (id uuid, actor_name text, task_title text, milestone_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id,
    case when a.actor_id is null or a.space_id is null then null
      else public.space_person_name(a.space_id, a.actor_id) end,
    case when v.visible then (select f.title from public.task_facts(a.task_kind, a.task_id) f) end,
    case when v.visible and a.task_kind = 'milestone'
      then (select t.milestone_id from public.tasks t where t.id = a.task_id) end
  from public.account_notifications a
  cross join lateral (
    select public.task_visible_to(a.task_kind, a.task_id, auth.uid()) as visible
  ) v
  where a.id = any (_ids[1:50]) and a.user_id = auth.uid() and a.task_id is not null;
$$;
revoke execute on function public.task_notification_labels(uuid[]) from public, anon;
grant execute on function public.task_notification_labels(uuid[]) to authenticated;

/**
 * The e-mail of one person about one task: the pending notifications given,
 * unless an e-mail about the same task went to them in the last minutes (more
 * steps in a row are one e-mail; the rest waits for the next one or the
 * morning digest). Marks them sent and returns their ids. Service role.
 */
create or replace function public.task_email_claim(
  _user uuid,
  _task_kind text,
  _task_id uuid,
  _ids uuid[],
  _window_minutes integer default 10
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  _claimed uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('task_email:' || _user::text, 0));
  if exists (
    select 1 from public.account_notifications a
    where a.user_id = _user and a.task_kind = _task_kind and a.task_id = _task_id
      and a.emailed_at > now() - make_interval(mins => greatest(_window_minutes, 0))
  ) then
    return '{}'::uuid[];
  end if;
  with claimed as (
    update public.account_notifications a
    set email_state = 'sent', emailed_at = now()
    where a.id = any (_ids) and a.user_id = _user and a.email_state = 'pending'
    returning a.id
  )
  select coalesce(array_agg(c.id), '{}'::uuid[]) into _claimed from claimed c;
  return _claimed;
end;
$$;
revoke execute on function public.task_email_claim(uuid, text, uuid, uuid[], integer) from public, anon, authenticated;
grant execute on function public.task_email_claim(uuid, text, uuid, uuid[], integer) to service_role;

/** The morning digest: the given pending notifications of a person, marked sent. Service role. */
create or replace function public.task_email_digest_claim(_user uuid, _ids uuid[])
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  _claimed uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('task_email:' || _user::text, 0));
  with claimed as (
    update public.account_notifications a
    set email_state = 'sent', emailed_at = now()
    where a.id = any (_ids) and a.user_id = _user and a.email_state = 'pending'
    returning a.id
  )
  select coalesce(array_agg(c.id), '{}'::uuid[]) into _claimed from claimed c;
  return _claimed;
end;
$$;
revoke execute on function public.task_email_digest_claim(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.task_email_digest_claim(uuid, uuid[]) to service_role;

/** An e-mail that did not go out: its notifications wait again. Service role. */
create or replace function public.task_email_release(_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.account_notifications
  set email_state = 'pending', emailed_at = null
  where id = any (_ids) and email_state = 'sent';
$$;
revoke execute on function public.task_email_release(uuid[]) from public, anon, authenticated;
grant execute on function public.task_email_release(uuid[]) to service_role;

-- -----------------------------------------------------------------------------
-- 4. Comments
-- -----------------------------------------------------------------------------

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references auth.users (id) on delete cascade,
  task_kind text not null check (public.task_kind_ok(task_kind)),
  task_id uuid not null,
  author_id uuid references auth.users (id) on delete set null,
  body text not null default '',
  -- The accounts the body mentions ("<@user id>"), read by the database.
  mentions uuid[] not null default '{}'::uuid[],
  -- "Needs work": the assignee marks it resolved.
  needs_action boolean not null default false,
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  via text not null default 'app' check (via in ('app', 'grady', 'mcp')),
  via_client text check (via_client is null or char_length(via_client) between 1 and 120),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  constraint task_comments_body_check
    check (deleted_at is not null or char_length(btrim(body)) between 1 and 4000),
  constraint task_comments_resolved_shape
    check (resolved_at is null or needs_action)
);
create index task_comments_task_idx on public.task_comments (task_kind, task_id, created_at);
create index task_comments_space_idx on public.task_comments (space_id);
create index task_comments_open_idx on public.task_comments (task_kind, task_id)
  where needs_action and resolved_at is null and deleted_at is null;

comment on table public.task_comments is
  'The thread of a task of any kind (34.2). Read by whoever sees the task; the author writes and edits their own; resolution only through task_comment_resolve().';

/**
 * The database's part of a comment: the space, the author, the times, the
 * origin and the mentions; afterwards only the body (edited), "needs work"
 * and the deletion change, and a deleted comment never again. Resolution
 * changes only inside task_comment_resolve() (SECURITY DEFINER). Invoker on
 * purpose: is_client_request() tells a client from those functions.
 */
create or replace function public.task_comments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _origin record;
begin
  if tg_op = 'INSERT' then
    new.space_id := public.task_space(new.task_kind, new.task_id);
    if new.space_id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if auth.uid() is not null then
      new.author_id := auth.uid();
    end if;
    new.body := btrim(coalesce(new.body, ''));
    new.mentions := public.deal_entry_mentions(new.body);
    new.created_at := now();
    new.edited_at := null;
    new.deleted_at := null;
    new.resolved_at := null;
    new.resolved_by := null;
    if auth.uid() is not null or new.via is null then
      select * into _origin from public.record_origin();
      new.via := coalesce(_origin.via, 'app');
      new.via_client := case when _origin.via = 'mcp' then _origin.client end;
    end if;
    return new;
  end if;

  if old.deleted_at is not null then
    raise exception 'comment_deleted' using errcode = 'P0001';
  end if;
  new.id := old.id;
  new.space_id := old.space_id;
  new.task_kind := old.task_kind;
  new.task_id := old.task_id;
  new.author_id := old.author_id;
  new.created_at := old.created_at;
  new.via := old.via;
  new.via_client := old.via_client;
  if public.is_client_request() then
    new.resolved_at := old.resolved_at;
    new.resolved_by := old.resolved_by;
  end if;
  if new.deleted_at is not null then
    new.deleted_at := now();
    new.body := '';
    new.mentions := '{}'::uuid[];
    new.needs_action := false;
    new.resolved_at := null;
    new.resolved_by := null;
    return new;
  end if;
  new.body := btrim(coalesce(new.body, ''));
  if new.body is distinct from old.body then
    new.edited_at := now();
    new.mentions := public.deal_entry_mentions(new.body);
  else
    new.edited_at := old.edited_at;
    new.mentions := old.mentions;
  end if;
  if not new.needs_action then
    new.resolved_at := null;
    new.resolved_by := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.task_comments_guard() from public, anon;

create trigger task_comments_guard before insert or update on public.task_comments
  for each row execute function public.task_comments_guard();
create trigger task_comments_writable before insert or update or delete on public.task_comments
  for each row execute function public.enforce_workspace_writable('space_id');

alter table public.task_comments enable row level security;
create policy task_comments_select on public.task_comments for select to authenticated
  using (
    space_id = (select auth.uid())
    or (
      space_id = any ((select public.member_spaces())::uuid[])
      and public.task_visible(task_kind, task_id)
    )
  );
create policy task_comments_insert on public.task_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      space_id = (select auth.uid())
      or (
        space_id = any ((select public.member_spaces())::uuid[])
        and public.task_visible(task_kind, task_id)
      )
    )
  );
create policy task_comments_update on public.task_comments for update to authenticated
  using (author_id = (select auth.uid()) and deleted_at is null)
  with check (author_id = (select auth.uid()));
revoke all on public.task_comments from anon;
grant select, insert on public.task_comments to authenticated;
grant update (body, needs_action, deleted_at) on public.task_comments to authenticated;
grant all on public.task_comments to service_role;

/**
 * Marks a comment that needs work resolved, or open again. The task's
 * assignee, the comment's author, the owner of the space or whoever edits
 * the task. Errors: not_found, comment_not_review, forbidden, read_only.
 */
create or replace function public.task_comment_resolve(_comment uuid, _resolved boolean default true)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.task_comments;
  _facts record;
  _at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into _row from public.task_comments c where c.id = _comment;
  if _row.id is null or _row.deleted_at is not null
     or not public.task_visible_to(_row.task_kind, _row.task_id, auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not _row.needs_action then
    raise exception 'comment_not_review' using errcode = 'P0001';
  end if;
  select * into _facts from public.task_facts(_row.task_kind, _row.task_id);
  if not (
    _row.author_id = auth.uid()
    or _facts.assignee = auth.uid()
    or _row.space_id = auth.uid()
    or public.task_editable(_row.task_kind, _row.task_id)
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.task_comments
  set resolved_at = case when _resolved then coalesce(resolved_at, now()) end,
      resolved_by = case when _resolved then coalesce(resolved_by, auth.uid()) end
  where id = _comment
  returning resolved_at into _at;
  return _at;
end;
$$;
revoke execute on function public.task_comment_resolve(uuid, boolean) from public, anon;
grant execute on function public.task_comment_resolve(uuid, boolean) to authenticated;

/**
 * "The comments are handled": every open comment that needs work on a task
 * the caller may resolve, before the task is ticked off. The count.
 */
create or replace function public.task_comments_resolve_all(_kind text, _id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _comment uuid;
  _count integer := 0;
begin
  if auth.uid() is null or not public.task_visible_to(_kind, _id, auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  for _comment in
    select c.id from public.task_comments c
    where c.task_kind = _kind and c.task_id = _id
      and c.needs_action and c.resolved_at is null and c.deleted_at is null
  loop
    perform public.task_comment_resolve(_comment, true);
    _count := _count + 1;
  end loop;
  return _count;
end;
$$;
revoke execute on function public.task_comments_resolve_all(text, uuid) from public, anon;
grant execute on function public.task_comments_resolve_all(text, uuid) to authenticated;

/**
 * Who hears about a comment. One notification per person, the strongest:
 * the assignee about work asked of them, the mentioned about the mention,
 * the assignee, the assigner and everybody who wrote in the thread about a
 * new comment. An edit reaches only the newly mentioned, newly asked work
 * the assignee, a resolution the author.
 */
create or replace function public.task_comments_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _facts record;
  _person uuid;
  _told uuid[] := '{}'::uuid[];
  _before uuid[] := '{}'::uuid[];
begin
  if _uid is null then
    return null;
  end if;
  select * into _facts from public.task_facts(new.task_kind, new.task_id);
  if _facts.space_id is null or coalesce(_facts.demo, false) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    if new.deleted_at is not null then
      return null;
    end if;
    if new.resolved_at is not null and old.resolved_at is null then
      perform public.task_notify(new.author_id, 'task_review_resolved', new.task_kind, new.task_id, new.id);
      return null;
    end if;
    if new.needs_action and not old.needs_action and _facts.assignee is not null then
      perform public.task_notify(_facts.assignee, 'task_review', new.task_kind, new.task_id, new.id);
      _told := _told || _facts.assignee;
    end if;
    _before := old.mentions;
    foreach _person in array new.mentions loop
      continue when _person = any (_before) or _person = any (_told);
      perform public.task_notify(_person, 'task_mention', new.task_kind, new.task_id, new.id);
    end loop;
    return null;
  end if;

  if new.needs_action and _facts.assignee is not null then
    perform public.task_notify(_facts.assignee, 'task_review', new.task_kind, new.task_id, new.id);
    _told := _told || _facts.assignee;
  end if;
  foreach _person in array new.mentions loop
    continue when _person = any (_told);
    perform public.task_notify(_person, 'task_mention', new.task_kind, new.task_id, new.id);
    _told := _told || _person;
  end loop;
  for _person in
    select distinct p from (
      select _facts.assignee as p
      union all select _facts.giver
      union all
      select c.author_id from public.task_comments c
      where c.task_kind = new.task_kind and c.task_id = new.task_id
        and c.id <> new.id and c.deleted_at is null
    ) people
    where p is not null
  loop
    continue when _person = any (_told);
    perform public.task_notify(_person, 'task_comment', new.task_kind, new.task_id, new.id);
    _told := _told || _person;
  end loop;
  return null;
end;
$$;
revoke execute on function public.task_comments_notify() from public, anon, authenticated;

create trigger task_comments_notify after insert or update on public.task_comments
  for each row execute function public.task_comments_notify();

-- -----------------------------------------------------------------------------
-- 5. Links and files
-- -----------------------------------------------------------------------------

/** The kind of a link by its host; the same rule as linkKind() in src/features/task-collab/links.ts. */
create or replace function public.task_link_kind(_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  with h as (
    select lower(coalesce(substring(_url from '^https://([^/:?#]+)'), '')) as host,
           lower(coalesce(_url, '')) as url
  )
  select case
    when host in ('docs.google.com') then 'google_docs'
    when host in ('drive.google.com') then 'google_drive'
    when host in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be') then 'youtube'
    when host = 'figma.com' or host like '%.figma.com' then 'figma'
    when host = 'canva.com' or host like '%.canva.com' or host = 'canva.link' then 'canva'
    when host in ('dropbox.com', 'www.dropbox.com', 'dl.dropboxusercontent.com', 'db.tt') then 'dropbox'
    else 'web'
  end
  from h;
$$;

create table public.task_links (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references auth.users (id) on delete cascade,
  task_kind text not null check (public.task_kind_ok(task_kind)),
  task_id uuid not null,
  comment_id uuid references public.task_comments (id) on delete cascade,
  url text not null check (url ~ '^https://[^\s/?#]+' and char_length(url) <= 2000),
  title text check (title is null or char_length(title) between 1 and 200),
  link_kind text not null default 'web'
    check (link_kind in ('google_drive', 'google_docs', 'youtube', 'figma', 'canva', 'dropbox', 'web')),
  created_by uuid references auth.users (id) on delete set null,
  via text not null default 'app' check (via in ('app', 'grady', 'mcp')),
  via_client text check (via_client is null or char_length(via_client) between 1 and 120),
  created_at timestamptz not null default now()
);
create index task_links_task_idx on public.task_links (task_kind, task_id, created_at);
create index task_links_space_idx on public.task_links (space_id);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references auth.users (id) on delete cascade,
  task_kind text not null check (public.task_kind_ok(task_kind)),
  task_id uuid not null,
  comment_id uuid references public.task_comments (id) on delete cascade,
  -- <space>/<kind>/<task>/<id>/<name> in the bucket task-files.
  path text not null unique check (char_length(path) <= 500),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (char_length(mime) between 3 and 120),
  size_bytes bigint not null check (size_bytes between 0 and 26214400),
  created_by uuid references auth.users (id) on delete set null,
  via text not null default 'app' check (via in ('app', 'grady', 'mcp')),
  via_client text check (via_client is null or char_length(via_client) between 1 and 120),
  created_at timestamptz not null default now()
);
create index task_attachments_task_idx on public.task_attachments (task_kind, task_id, created_at);
create index task_attachments_space_idx on public.task_attachments (space_id);

/**
 * The database's part of a link or a file: the space, who added it, when,
 * the origin, a link's kind; a comment of the same task only. A file's path
 * must be the task's folder in the bucket. Nothing changes afterwards.
 */
create or replace function public.task_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _origin record;
begin
  if tg_op = 'UPDATE' then
    raise exception 'immutable' using errcode = 'P0001';
  end if;
  new.space_id := public.task_space(new.task_kind, new.task_id);
  if new.space_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if new.comment_id is not null and not exists (
    select 1 from public.task_comments c
    where c.id = new.comment_id and c.task_kind = new.task_kind and c.task_id = new.task_id
      and c.deleted_at is null
  ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  new.created_at := now();
  if auth.uid() is not null or new.via is null then
    select * into _origin from public.record_origin();
    new.via := coalesce(_origin.via, 'app');
    new.via_client := case when _origin.via = 'mcp' then _origin.client end;
  end if;
  if tg_table_name = 'task_links' then
    new.link_kind := public.task_link_kind(new.url);
    new.title := nullif(btrim(coalesce(new.title, '')), '');
  else
    -- A client lists only a file it put into the task's folder; its size and
    -- type are the stored object's.
    if public.is_client_request() then
      select coalesce((to_jsonb(o) -> 'metadata' ->> 'size')::bigint, new.size_bytes),
             coalesce(nullif(to_jsonb(o) -> 'metadata' ->> 'mimetype', ''), new.mime)
        into new.size_bytes, new.mime
      from storage.objects o
      where o.bucket_id = 'task-files' and o.name = new.path;
      if not found then
        raise exception 'file_missing' using errcode = 'P0002';
      end if;
    end if;
    if split_part(new.path, '/', 1) <> new.space_id::text
       or split_part(new.path, '/', 2) <> new.task_kind
       or split_part(new.path, '/', 3) <> new.task_id::text
       or split_part(new.path, '/', 4) <> new.id::text
       or array_length(string_to_array(new.path, '/'), 1) <> 5
       or new.path like '%..%' then
      raise exception 'invalid_path' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.task_items_guard() from public, anon;

create trigger task_links_guard before insert or update on public.task_links
  for each row execute function public.task_items_guard();
create trigger task_attachments_guard before insert or update on public.task_attachments
  for each row execute function public.task_items_guard();
create trigger task_links_writable before insert or update or delete on public.task_links
  for each row execute function public.enforce_workspace_writable('space_id');
create trigger task_attachments_writable before insert or update or delete on public.task_attachments
  for each row execute function public.enforce_workspace_writable('space_id');

alter table public.task_links enable row level security;
alter table public.task_attachments enable row level security;

create policy task_links_select on public.task_links for select to authenticated
  using (
    space_id = (select auth.uid())
    or (space_id = any ((select public.member_spaces())::uuid[]) and public.task_visible(task_kind, task_id))
  );
create policy task_links_insert on public.task_links for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      space_id = (select auth.uid())
      or (space_id = any ((select public.member_spaces())::uuid[]) and public.task_visible(task_kind, task_id))
    )
  );
create policy task_links_delete on public.task_links for delete to authenticated
  using (
    space_id = (select auth.uid())
    or (created_by = (select auth.uid()) and space_id = any ((select public.member_spaces())::uuid[]))
  );

create policy task_attachments_select on public.task_attachments for select to authenticated
  using (
    space_id = (select auth.uid())
    or (space_id = any ((select public.member_spaces())::uuid[]) and public.task_visible(task_kind, task_id))
  );
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      space_id = (select auth.uid())
      or (space_id = any ((select public.member_spaces())::uuid[]) and public.task_visible(task_kind, task_id))
    )
  );
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using (
    space_id = (select auth.uid())
    or (created_by = (select auth.uid()) and space_id = any ((select public.member_spaces())::uuid[]))
  );

revoke all on public.task_links, public.task_attachments from anon;
grant select, insert, delete on public.task_links, public.task_attachments to authenticated;
grant all on public.task_links, public.task_attachments to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-files', 'task-files', false, 26214400, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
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
  'text/csv',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'audio/mpeg',
  'audio/mp4'
])
on conflict (id) do nothing;

/** The task of a file path <space>/<kind>/<task>/<id>/<name>: (kind, id) when the space is the task's. */
create or replace function public.task_file_task(_path text)
returns table (task_kind text, task_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  _kind text := split_part(coalesce(_path, ''), '/', 2);
  _task text := split_part(coalesce(_path, ''), '/', 3);
begin
  if coalesce(array_length(string_to_array(coalesce(_path, ''), '/'), 1), 0) <> 5
     or _path like '%..%'
     or not public.task_kind_ok(_kind)
     or _task !~* _uuid
     or split_part(_path, '/', 4) !~* _uuid then
    return;
  end if;
  if public.task_space(_kind, _task::uuid)::text is distinct from split_part(_path, '/', 1) then
    return;
  end if;
  return query select _kind, _task::uuid;
end;
$$;
revoke execute on function public.task_file_task(text) from public, anon;
grant execute on function public.task_file_task(text) to authenticated, service_role;

/** Whether the caller sees the task of a file path (invoker: the task's own policies). */
create or replace function public.task_file_visible(_path text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select public.task_visible(f.task_kind, f.task_id) from public.task_file_task(_path) f
  ), false);
$$;
revoke execute on function public.task_file_visible(text) from public, anon;
grant execute on function public.task_file_visible(text) to authenticated, service_role;

/** Whether the space of a file path takes writes (not read-only); for the bucket's policy. */
create or replace function public.task_file_space_writable(_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space text := split_part(coalesce(_path, ''), '/', 1);
begin
  if _space !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return not coalesce(public.workspace_read_only(_space::uuid), false);
end;
$$;
revoke execute on function public.task_file_space_writable(text) from public, anon;
grant execute on function public.task_file_space_writable(text) to authenticated, service_role;

drop policy if exists "task_files_select" on storage.objects;
create policy "task_files_select" on storage.objects for select to authenticated
  using (bucket_id = 'task-files' and public.task_file_visible(name));
drop policy if exists "task_files_insert" on storage.objects;
create policy "task_files_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'task-files'
    and public.task_file_visible(name)
    and public.task_file_space_writable(name)
  );
-- One's own upload, or anything in one's own space.
drop policy if exists "task_files_delete" on storage.objects;
create policy "task_files_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'task-files'
    and (owner = auth.uid() or split_part(name, '/', 1) = auth.uid()::text)
  );

/**
 * Files no row lists (an upload never saved, a file whose task is gone),
 * older than a day, for the daily cron to remove through the storage API.
 * Service role.
 */
create or replace function public.task_orphan_files(_limit integer default 200)
returns table (path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'task-files'
      and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.task_attachments a where a.path = o.name)
    order by o.created_at
    limit greatest(least(_limit, 1000), 0);
end;
$$;
revoke execute on function public.task_orphan_files(integer) from public, anon, authenticated;
grant execute on function public.task_orphan_files(integer) to service_role;

-- -----------------------------------------------------------------------------
-- 6. Relays: when one task is done, the next may start
-- -----------------------------------------------------------------------------

create table public.task_dependencies (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references auth.users (id) on delete cascade,
  blocker_kind text not null check (blocker_kind in ('milestone', 'crm')),
  blocker_id uuid not null,
  blocked_kind text not null check (blocked_kind in ('milestone', 'crm')),
  blocked_id uuid not null,
  created_by uuid references auth.users (id) on delete set null,
  via text not null default 'app' check (via in ('app', 'grady', 'mcp')),
  created_at timestamptz not null default now(),
  constraint task_dependencies_not_self check (blocker_kind <> blocked_kind or blocker_id <> blocked_id),
  unique (blocker_kind, blocker_id, blocked_kind, blocked_id)
);
create index task_dependencies_blocked_idx on public.task_dependencies (blocked_kind, blocked_id);
create index task_dependencies_space_idx on public.task_dependencies (space_id);

alter table public.task_dependencies enable row level security;
create policy task_dependencies_select on public.task_dependencies for select to authenticated
  using (
    space_id = (select auth.uid())
    or (
      space_id = any ((select public.member_spaces())::uuid[])
      and (public.task_visible(blocked_kind, blocked_id) or public.task_visible(blocker_kind, blocker_id))
    )
  );
revoke all on public.task_dependencies from anon;
revoke insert, update, delete on public.task_dependencies from authenticated;
grant select on public.task_dependencies to authenticated;
grant all on public.task_dependencies to service_role;

create trigger task_dependencies_writable before insert or update or delete on public.task_dependencies
  for each row execute function public.enforce_workspace_writable('space_id');

/** Open blockers of a task, whether the caller sees them or not (only in its own companies). */
create or replace function public.task_open_blockers(_kind text, _id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.task_dependencies d
  left join public.tasks t on d.blocker_kind = 'milestone' and t.id = d.blocker_id
  left join public.crm_tasks c on d.blocker_kind = 'crm' and c.id = d.blocker_id
  where d.blocked_kind = _kind and d.blocked_id = _id
    -- A client learns nothing about tasks of companies it does not belong to.
    and (auth.uid() is null or public.is_space_member(d.space_id))
    and coalesce(t.status::text, c.status::text) is not null
    and coalesce(t.status::text, c.status::text) <> 'done';
$$;
revoke execute on function public.task_open_blockers(text, uuid) from public, anon;
grant execute on function public.task_open_blockers(text, uuid) to authenticated, service_role;

/**
 * Sets "when _blocker is done, _blocked may start". Both tasks of one space,
 * the caller sees both and changes one of them; no cycle (a task never waits
 * for itself through others). Returns the dependency's id. Errors: not_found,
 * forbidden, dependency_cycle, dependency_space, read_only.
 */
create or replace function public.task_dependency_set(
  _blocker_kind text,
  _blocker uuid,
  _blocked_kind text,
  _blocked uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _other uuid;
  _id uuid;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if _blocker_kind not in ('milestone', 'crm') or _blocked_kind not in ('milestone', 'crm') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if _blocker_kind = _blocked_kind and _blocker = _blocked then
    raise exception 'dependency_cycle' using errcode = 'P0001';
  end if;
  _space := public.task_space(_blocker_kind, _blocker);
  _other := public.task_space(_blocked_kind, _blocked);
  if _space is null or _other is null
     or not public.task_visible_to(_blocker_kind, _blocker, auth.uid())
     or not public.task_visible_to(_blocked_kind, _blocked, auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if _space <> _other then
    raise exception 'dependency_space' using errcode = 'P0001';
  end if;
  if not (public.task_editable(_blocker_kind, _blocker) or public.task_editable(_blocked_kind, _blocked)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('task_dependencies:' || _space::text, 0));
  -- A cycle: the blocker already waits (directly or not) for the blocked task.
  if exists (
    with recursive chain (kind, id) as (
      select d.blocker_kind, d.blocker_id from public.task_dependencies d
      where d.blocked_kind = _blocker_kind and d.blocked_id = _blocker
      union
      select d.blocker_kind, d.blocker_id from public.task_dependencies d
      join chain on d.blocked_kind = chain.kind and d.blocked_id = chain.id
    )
    select 1 from chain where chain.kind = _blocked_kind and chain.id = _blocked
  ) then
    raise exception 'dependency_cycle' using errcode = 'P0001';
  end if;
  insert into public.task_dependencies (space_id, blocker_kind, blocker_id, blocked_kind, blocked_id, created_by, via)
  values (_space, _blocker_kind, _blocker, _blocked_kind, _blocked, auth.uid(), public.activity_via())
  on conflict (blocker_kind, blocker_id, blocked_kind, blocked_id) do nothing
  returning id into _id;
  if _id is null then
    select d.id into _id from public.task_dependencies d
    where d.blocker_kind = _blocker_kind and d.blocker_id = _blocker
      and d.blocked_kind = _blocked_kind and d.blocked_id = _blocked;
  end if;
  return _id;
end;
$$;
revoke execute on function public.task_dependency_set(text, uuid, text, uuid) from public, anon;
grant execute on function public.task_dependency_set(text, uuid, text, uuid) to authenticated;

/** Removes a dependency: whoever could set it. True when one was removed. */
create or replace function public.task_dependency_remove(_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.task_dependencies;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into _row from public.task_dependencies d where d.id = _id;
  if _row.id is null or not public.is_space_member(_row.space_id) then
    return false;
  end if;
  if not (
    _row.space_id = auth.uid()
    or public.task_editable(_row.blocker_kind, _row.blocker_id)
    or public.task_editable(_row.blocked_kind, _row.blocked_id)
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.task_dependencies where id = _id;
  return true;
end;
$$;
revoke execute on function public.task_dependency_remove(uuid) from public, anon;
grant execute on function public.task_dependency_remove(uuid) to authenticated;

/**
 * A task with an open blocker is not ticked off (task_blocked); a ticked-off
 * blocker tells whoever works on a task it opened ("you can start"), one
 * reopened tells them it waits again. Runs for signed-in steps only.
 */
create or replace function public.task_relay_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _kind text := case tg_table_name when 'tasks' then 'milestone' else 'crm' end;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.status::text = 'done' and old.status::text <> 'done'
     and public.task_open_blockers(_kind, new.id) > 0 then
    raise exception 'task_blocked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.task_relay_guard() from public, anon, authenticated;

create or replace function public.task_relay_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _kind text := case tg_table_name when 'tasks' then 'milestone' else 'crm' end;
  _dep record;
  _facts record;
begin
  if auth.uid() is null or new.status::text = old.status::text then
    return null;
  end if;
  if new.status::text = 'done' then
    for _dep in
      select d.blocked_kind, d.blocked_id from public.task_dependencies d
      where d.blocker_kind = _kind and d.blocker_id = new.id
    loop
      select * into _facts from public.task_facts(_dep.blocked_kind, _dep.blocked_id);
      continue when _facts.space_id is null or _facts.done;
      continue when public.task_open_blockers(_dep.blocked_kind, _dep.blocked_id) > 0;
      perform public.task_notify(_facts.assignee, 'task_unblocked', _dep.blocked_kind, _dep.blocked_id);
    end loop;
  elsif old.status::text = 'done' then
    for _dep in
      select d.blocked_kind, d.blocked_id from public.task_dependencies d
      where d.blocker_kind = _kind and d.blocker_id = new.id
    loop
      select * into _facts from public.task_facts(_dep.blocked_kind, _dep.blocked_id);
      continue when _facts.space_id is null or _facts.done;
      perform public.task_notify(_facts.assignee, 'task_blocked', _dep.blocked_kind, _dep.blocked_id);
    end loop;
  end if;
  return null;
end;
$$;
revoke execute on function public.task_relay_notify() from public, anon, authenticated;

create trigger tasks_relay_guard before update of status on public.tasks
  for each row execute function public.task_relay_guard();
create trigger crm_tasks_relay_guard before update of status on public.crm_tasks
  for each row execute function public.task_relay_guard();
create trigger tasks_relay_notify after update of status on public.tasks
  for each row execute function public.task_relay_notify();
create trigger crm_tasks_relay_notify after update of status on public.crm_tasks
  for each row execute function public.task_relay_notify();

/** A task that goes away takes its relays along (nobody waits for it any more). */
create or replace function public.task_dependencies_detach()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _kind text := case tg_table_name when 'tasks' then 'milestone' else 'crm' end;
begin
  delete from public.task_dependencies d
  where (d.blocker_kind = _kind and d.blocker_id = old.id)
     or (d.blocked_kind = _kind and d.blocked_id = old.id);
  return null;
end;
$$;
revoke execute on function public.task_dependencies_detach() from public, anon, authenticated;

create trigger tasks_dependencies_detach after delete on public.tasks
  for each row execute function public.task_dependencies_detach();
create trigger crm_tasks_dependencies_detach after delete on public.crm_tasks
  for each row execute function public.task_dependencies_detach();

-- -----------------------------------------------------------------------------
-- 7. Assignment and due dates in the bell
-- -----------------------------------------------------------------------------

create or replace function public.task_assignment_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _kind text := case tg_table_name
    when 'tasks' then 'milestone' when 'crm_tasks' then 'crm' else 'owner' end;
  _assignee uuid;
  _old_assignee uuid;
  _giver uuid;
  _due_changed boolean := false;
begin
  if auth.uid() is null then
    return null;
  end if;
  if _kind = 'owner' then
    select w.user_id into _assignee from public.workers w
    where w.id = new.worker_id and w.owner_id = new.owner_id and w.status = 'active';
    if tg_op = 'UPDATE' then
      select w.user_id into _old_assignee from public.workers w
      where w.id = old.worker_id and w.owner_id = old.owner_id;
      _due_changed := new.due_date is distinct from old.due_date;
    end if;
    _giver := coalesce(new.assigned_by, new.owner_id);
  elsif _kind = 'milestone' then
    _assignee := new.assignee_id;
    if tg_op = 'UPDATE' then
      _old_assignee := old.assignee_id;
      _due_changed := new.due_date is distinct from old.due_date;
    end if;
    _giver := new.assigned_by;
  else
    _assignee := new.assignee_id;
    if tg_op = 'UPDATE' then
      _old_assignee := old.assignee_id;
      _due_changed := new.due_at is distinct from old.due_at;
    end if;
    _giver := new.created_by;
  end if;

  if _assignee is not null and (tg_op = 'INSERT' or _assignee is distinct from _old_assignee) then
    perform public.task_notify(_assignee, 'task_assigned', _kind, new.id);
  elsif tg_op = 'UPDATE' and _due_changed and new.status::text <> 'done' then
    perform public.task_notify(_assignee, 'task_due_changed', _kind, new.id);
    if _giver is distinct from _assignee then
      perform public.task_notify(_giver, 'task_due_changed', _kind, new.id);
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.task_assignment_notify() from public, anon, authenticated;

create trigger tasks_assignment_notify after insert or update of assignee_id, due_date on public.tasks
  for each row execute function public.task_assignment_notify();
create trigger crm_tasks_assignment_notify after insert or update of assignee_id, due_at on public.crm_tasks
  for each row execute function public.task_assignment_notify();
create trigger worker_tasks_assignment_notify after insert or update of worker_id, due_date on public.worker_tasks
  for each row execute function public.task_assignment_notify();

/**
 * The daily cron: "due tomorrow" and "overdue" to whoever works on an open
 * task, once per task and due date, by days in the person's own time zone.
 * Overdue looks back a week, so a first run does not wake up old tasks.
 * Service role. The number of notifications made.
 */
create or replace function public.task_deadline_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row record;
  _count integer := 0;
  _before integer;
begin
  for _row in
    with people as (
      select u.user_id, coalesce(nullif(u.timezone, ''), 'Europe/Prague') as tz
      from public.user_settings u
    ),
    days as (
      select p.user_id, p.tz, (now() at time zone p.tz)::date as today from people p
    ),
    open_tasks as (
      select 'milestone'::text as kind, t.id, t.assignee_id as person, t.due_date as due_day, null::timestamptz as due_at
      from public.tasks t
      where t.assignee_id is not null and t.status <> 'done' and t.due_date is not null
        and not t.is_demo and t.due_date between current_date - 8 and current_date + 2
      union all
      select 'crm', c.id, c.assignee_id, null, c.due_at
      from public.crm_tasks c
      where c.assignee_id is not null and c.status <> 'done' and not c.is_demo
        and c.due_at between now() - interval '8 days' and now() + interval '2 days'
      union all
      select 'owner', w.id, k.user_id, w.due_date, null
      from public.worker_tasks w
      join public.workers k on k.id = w.worker_id and k.owner_id = w.owner_id and k.status = 'active'
      where k.user_id is not null and w.status <> 'done' and w.due_date is not null
        and w.due_date between current_date - 8 and current_date + 2
    )
    select o.kind, o.id, o.person,
      coalesce(o.due_day, (o.due_at at time zone coalesce(d.tz, 'Europe/Prague'))::date) as due,
      o.due_at,
      coalesce(d.today, (now() at time zone 'Europe/Prague')::date) as today
    from open_tasks o
    left join days d on d.user_id = o.person
  loop
    _before := _count;
    if _row.due = _row.today + 1 then
      perform public.task_notify(_row.person, 'task_due_soon', _row.kind, _row.id, null,
        'due_soon:' || _row.kind || ':' || _row.id || ':' || _row.due);
      _count := _count + 1;
    elsif (_row.due_at is not null and _row.due_at < now() and _row.due >= _row.today - 7)
       or (_row.due_at is null and _row.due < _row.today and _row.due >= _row.today - 7) then
      perform public.task_notify(_row.person, 'task_overdue', _row.kind, _row.id, null,
        'overdue:' || _row.kind || ':' || _row.id || ':' || _row.due);
      _count := _count + 1;
    end if;
  end loop;
  return _count;
end;
$$;
revoke execute on function public.task_deadline_notifications() from public, anon, authenticated;
grant execute on function public.task_deadline_notifications() to service_role;

-- -----------------------------------------------------------------------------
-- 8. Reading: when the account last opened a task; the badges of a list
-- -----------------------------------------------------------------------------

create table public.task_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  task_kind text not null check (public.task_kind_ok(task_kind)),
  task_id uuid not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, task_kind, task_id)
);
alter table public.task_reads enable row level security;
create policy task_reads_own on public.task_reads for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.task_reads from anon;
grant select, insert, update, delete on public.task_reads to authenticated;
grant all on public.task_reads to service_role;

/** The account opened a task now (the dot "new" goes away). */
create or replace function public.task_mark_seen(_kind text, _id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.task_reads (user_id, task_kind, task_id, seen_at)
  select auth.uid(), _kind, _id, now()
  where auth.uid() is not null and public.task_kind_ok(_kind) and public.task_visible(_kind, _id)
  on conflict (user_id, task_kind, task_id) do update set seen_at = excluded.seen_at;
$$;
revoke execute on function public.task_mark_seen(text, uuid) from public, anon;
grant execute on function public.task_mark_seen(text, uuid) to authenticated;

/**
 * The badges of tasks in a list, as the caller sees them (invoker: every
 * table's own policies): comments, those new since the caller's last visit
 * (by others), open comments that need work, files, links, open blockers and
 * the first of them (its title only when the caller sees it). At most 500.
 */
create or replace function public.task_badges(_kind text, _ids uuid[])
returns table (
  task_id uuid,
  comments integer,
  unread integer,
  open_reviews integer,
  files integer,
  links integer,
  blockers_open integer,
  blocker_kind text,
  blocker_id uuid,
  blocker_title text,
  blocker_assignee uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  with ids as (select distinct unnest(_ids[1:500]) as id)
  select i.id,
    (select count(*)::integer from public.task_comments c
      where c.task_kind = _kind and c.task_id = i.id and c.deleted_at is null),
    (select count(*)::integer from public.task_comments c
      left join public.task_reads r
        on r.user_id = auth.uid() and r.task_kind = _kind and r.task_id = i.id
      where c.task_kind = _kind and c.task_id = i.id and c.deleted_at is null
        and c.author_id is distinct from auth.uid()
        and c.created_at > coalesce(r.seen_at, '-infinity'::timestamptz)),
    (select count(*)::integer from public.task_comments c
      where c.task_kind = _kind and c.task_id = i.id
        and c.needs_action and c.resolved_at is null and c.deleted_at is null),
    (select count(*)::integer from public.task_attachments a
      where a.task_kind = _kind and a.task_id = i.id),
    (select count(*)::integer from public.task_links l
      where l.task_kind = _kind and l.task_id = i.id),
    coalesce(public.task_open_blockers(_kind, i.id), 0),
    b.blocker_kind, b.blocker_id,
    coalesce(
      (select t.title from public.tasks t where b.blocker_kind = 'milestone' and t.id = b.blocker_id),
      (select c.title from public.crm_tasks c where b.blocker_kind = 'crm' and c.id = b.blocker_id)
    ),
    coalesce(
      (select t.assignee_id from public.tasks t where b.blocker_kind = 'milestone' and t.id = b.blocker_id),
      (select c.assignee_id from public.crm_tasks c where b.blocker_kind = 'crm' and c.id = b.blocker_id)
    )
  from ids i
  left join lateral (
    select d.blocker_kind, d.blocker_id
    from public.task_dependencies d
    left join public.tasks t on d.blocker_kind = 'milestone' and t.id = d.blocker_id
    left join public.crm_tasks c on d.blocker_kind = 'crm' and c.id = d.blocker_id
    where _kind in ('milestone', 'crm') and d.blocked_kind = _kind and d.blocked_id = i.id
      and coalesce(t.status::text, c.status::text, 'todo') <> 'done'
    order by d.created_at
    limit 1
  ) b on true
  where public.task_kind_ok(_kind);
$$;
revoke execute on function public.task_badges(text, uuid[]) from public, anon;
grant execute on function public.task_badges(text, uuid[]) to authenticated;

/**
 * Tasks of the caller in a space whose last blocker was ticked off since
 * _since: "you can start" in Today.
 */
create or replace function public.task_unblocked_for_me(_space uuid, _since timestamptz)
returns table (task_kind text, task_id uuid, title text, unblocked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- Only the caller's own tasks; the blockers count whoever sees them.
  with mine as (
    select 'milestone'::text as kind, t.id, t.title
    from public.tasks t
    where t.user_id = _space and t.assignee_id = auth.uid() and t.status <> 'done'
      and public.is_space_member(_space)
    union all
    select 'crm', c.id, c.title
    from public.crm_tasks c
    where c.user_id = _space and c.assignee_id = auth.uid() and c.status <> 'done'
      and public.is_space_member(_space)
  ),
  relays as (
    select m.kind, m.id, m.title,
      max(coalesce(t.completed_at, t.updated_at, c.completed_at)) as last_done,
      bool_and(coalesce(t.status::text, c.status::text, 'done') = 'done') as all_done
    from mine m
    join public.task_dependencies d on d.blocked_kind = m.kind and d.blocked_id = m.id
    left join public.tasks t on d.blocker_kind = 'milestone' and t.id = d.blocker_id
    left join public.crm_tasks c on d.blocker_kind = 'crm' and c.id = d.blocker_id
    group by m.kind, m.id, m.title
  )
  select r.kind, r.id, r.title, r.last_done
  from relays r
  where r.all_done and r.last_done >= _since
  order by r.last_done desc
  limit 50;
$$;
revoke execute on function public.task_unblocked_for_me(uuid, timestamptz) from public, anon;
grant execute on function public.task_unblocked_for_me(uuid, timestamptz) to authenticated;

/**
 * Leftovers of tasks that are gone for good (deleted and no longer in the
 * trash): their comments, links and file rows. The files themselves go with
 * task_orphan_files(). Service role; the count.
 */
create or replace function public.purge_task_leftovers()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _n integer;
begin
  with gone as (
    select x.task_kind, x.task_id from (
      select c.task_kind, c.task_id from public.task_comments c
      union select l.task_kind, l.task_id from public.task_links l
      union select a.task_kind, a.task_id from public.task_attachments a
    ) x
    where public.task_space_any(x.task_kind, x.task_id) is null
      and not exists (
        select 1 from public.trash_items ti
        where ti.record_id = x.task_id and ti.restored_at is null
      )
    limit 500
  ),
  removed_links as (
    delete from public.task_links l using gone g
    where l.task_kind = g.task_kind and l.task_id = g.task_id returning 1
  ),
  removed_files as (
    delete from public.task_attachments a using gone g
    where a.task_kind = g.task_kind and a.task_id = g.task_id returning 1
  ),
  removed_comments as (
    delete from public.task_comments c using gone g
    where c.task_kind = g.task_kind and c.task_id = g.task_id returning 1
  )
  select (select count(*) from removed_links) + (select count(*) from removed_files)
    + (select count(*) from removed_comments)
  into _n;
  return coalesce(_n, 0);
end;
$$;

/** The space of a task whatever the caller (null = the task is gone). Internal. */
create or replace function public.task_space_any(_kind text, _id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select t.user_id from public.tasks t where _kind = 'milestone' and t.id = _id),
    (select t.user_id from public.crm_tasks t where _kind = 'crm' and t.id = _id),
    (select t.owner_id from public.worker_tasks t where _kind = 'owner' and t.id = _id)
  );
$$;
revoke execute on function public.task_space_any(text, uuid) from public, anon, authenticated;
revoke execute on function public.purge_task_leftovers() from public, anon, authenticated;
grant execute on function public.purge_task_leftovers() to service_role;

-- -----------------------------------------------------------------------------
-- 9. The analytics catalog (events.ts)
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('task_comment_added', 'milestones', true),
  ('task_comment_edited', 'milestones', true),
  ('task_comment_deleted', 'milestones', true),
  ('task_comment_resolved', 'milestones', true),
  ('task_link_added', 'milestones', true),
  ('task_link_removed', 'milestones', true),
  ('task_file_added', 'milestones', true),
  ('task_file_removed', 'milestones', true),
  ('task_dependency_set', 'milestones', true),
  ('task_dependency_removed', 'milestones', true),
  ('task_review_gate', 'milestones', false),
  ('task_relay_arrows_toggled', 'milestones', false),
  ('task_created_via_filtered', 'milestones', false),
  ('task_notifications_saved', 'settings', true),
  ('task_email_sent', 'email', false)
on conflict (event) do nothing;

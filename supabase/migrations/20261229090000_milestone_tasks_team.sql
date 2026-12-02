-- =============================================================================
-- Tasks of milestones for the team (step 34.1)
--   * tasks.assignee_id: who works on a task (a member of the task's space,
--     null = nobody), with assigned_by / assigned_at stamped by the database
--     (tasks_assignee_guard). Whoever does not edit the milestone and is the
--     assignee changes only the status, the description and the due date of
--     their own task. Leaving the company frees their open tasks.
--   * Who sees a milestone, like a note (28.3):
--       milestones.company_access  none | viewer | editor: the whole company
--                                   (every member with the Milestones right)
--       milestone_shares           people and groups, viewer | editor
--       milestones.created_by      the author edits their own milestone
--     always within the section right (view to read, update to change), and
--     the owner of the space sees everything. Milestones made before this step
--     keep 'editor' for the whole company, i.e. what the section right gave
--     so far; a new milestone gets the space's default
--     (user_settings.milestone_default_access, recommended: the company
--     reads, the author and the assignees of their tasks edit).
--   * Whoever has a task of a milestone assigned sees that task, everything
--     above it and below it, and the milestone itself, even without a share
--     or the Milestones right (the Tasks section shows it with the milestone's
--     label).
--   * milestones.week_start: the Monday of a weekly milestone ("Week 49"),
--     so the next week finds the previous one.
--   * Search, move_task(), the rewards (the assignee gets the reward of a
--     task, otherwise whoever ticks it off) and the company tree follow.
-- Additive only: new columns with defaults or null, a new table, new
-- functions; policies and functions replaced with new definitions.
-- =============================================================================

-- pg_trgm before the search function below sets its threshold.
select extensions.similarity('', '');

-- -----------------------------------------------------------------------------
-- 1. Columns
-- -----------------------------------------------------------------------------

alter table public.tasks
  add column assignee_id uuid references auth.users (id) on delete set null,
  add column assigned_by uuid references auth.users (id) on delete set null,
  add column assigned_at timestamptz;
create index tasks_assignee_idx on public.tasks (assignee_id, user_id) where assignee_id is not null;

alter table public.milestones
  add column created_by uuid references auth.users (id) on delete set null,
  add column company_access text not null default 'editor'
    constraint milestones_company_access_check check (company_access in ('none', 'viewer', 'editor')),
  add column week_start date
    constraint milestones_week_start_monday check (week_start is null or extract(isodow from week_start) = 1);
create index milestones_week_idx on public.milestones (user_id, week_start) where week_start is not null;

alter table public.user_settings
  add column milestone_default_access text not null default 'viewer'
    constraint user_settings_milestone_default_access_check
      check (milestone_default_access in ('none', 'viewer', 'editor'));

comment on column public.tasks.assignee_id is
  'Who works on the task: a member of the space, null = nobody (34.1). assigned_by / assigned_at are stamped by tasks_assignee_guard.';
comment on column public.milestones.company_access is
  'What the whole company may do with the milestone within its Milestones right: none, viewer, editor (34.1). Changed only by milestone_share_set / milestone_share_remove.';
comment on column public.user_settings.milestone_default_access is
  'The company access a new milestone of this space gets (34.1).';

-- -----------------------------------------------------------------------------
-- 2. Shares of a milestone with people and groups
-- -----------------------------------------------------------------------------

create table public.milestone_shares (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references auth.users (id) on delete cascade,
  milestone_id uuid not null references public.milestones (id) on delete cascade,
  target_kind text not null check (target_kind in ('member', 'group')),
  target_user_id uuid references auth.users (id) on delete cascade,
  group_id uuid references public.worker_groups (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint milestone_shares_target_shape check (
    (target_kind = 'member' and target_user_id is not null and group_id is null)
    or (target_kind = 'group' and group_id is not null and target_user_id is null)
  )
);
comment on table public.milestone_shares is
  'Who a milestone is shared with besides the whole company (a member or a group) and how. Written only by milestone_share_set / milestone_share_remove (34.1).';
create unique index milestone_shares_target_unique
  on public.milestone_shares (milestone_id, target_kind, coalesce(target_user_id, group_id));
create index milestone_shares_space_idx on public.milestone_shares (space_id);
create index milestone_shares_user_idx on public.milestone_shares (target_user_id) where target_user_id is not null;
create index milestone_shares_group_idx on public.milestone_shares (group_id) where group_id is not null;

create trigger set_updated_at before update on public.milestone_shares
  for each row execute function public.set_updated_at();
create trigger milestone_shares_writable before insert or update or delete on public.milestone_shares
  for each row execute function public.enforce_workspace_writable('space_id');

-- -----------------------------------------------------------------------------
-- 3. Who reaches what. *_of(user) are internal; the wrappers without an
--    argument are for the signed-in account (policies, the app).
-- -----------------------------------------------------------------------------

-- Milestones of companies where the account works, that it sees, and whether
-- it may change them: the highest of authorship, the company access and the
-- shares to it or its groups, within the Milestones right of that company.
create or replace function public.milestone_reach_of(_user uuid)
returns table (milestone_id uuid, can_edit boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with spaces as (
    select m.space_id, m.worker_id,
      public.worker_grant(m.worker_id, 'milestones', 'view') as can_view,
      public.worker_grant(m.worker_id, 'milestones', 'view')
        and public.worker_grant(m.worker_id, 'milestones', 'update') as can_update
    from public.memberships m
    where m.user_id = _user and m.role = 'worker' and m.status = 'active'
  ),
  my_groups as (
    select gm.group_id
    from spaces s
    join public.worker_group_members gm on gm.worker_id = s.worker_id
  ),
  shared as (
    select sh.milestone_id, max(case sh.role when 'editor' then 2 else 1 end) as lvl
    from public.milestone_shares sh
    where sh.space_id in (select s.space_id from spaces s)
      and (
        (sh.target_kind = 'member' and sh.target_user_id = _user)
        or (sh.target_kind = 'group' and sh.group_id in (select g.group_id from my_groups g))
      )
    group by sh.milestone_id
  ),
  levels as (
    select mi.id, s.can_update,
      greatest(
        case when mi.created_by = _user then 2 else 0 end,
        case mi.company_access when 'editor' then 2 when 'viewer' then 1 else 0 end,
        coalesce(sh.lvl, 0)
      ) as lvl
    from public.milestones mi
    join spaces s on s.space_id = mi.user_id and s.can_view
    left join shared sh on sh.milestone_id = mi.id
  )
  select l.id, l.lvl >= 2 and l.can_update
  from levels l
  where l.lvl >= 1;
$$;
revoke execute on function public.milestone_reach_of(uuid) from public, anon, authenticated;

-- The milestones of other companies the signed-in account reads ('view') or
-- changes ('edit'). One array per statement for the policies.
create or replace function public.milestone_reach(_level text)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then '{}'::uuid[] else coalesce(array(
    select r.milestone_id from public.milestone_reach_of(auth.uid()) r
    where _level = 'view' or (_level = 'edit' and r.can_edit)
  ), '{}') end;
$$;
revoke execute on function public.milestone_reach(text) from public, anon;
grant execute on function public.milestone_reach(text) to authenticated, service_role;

-- Tasks of other companies assigned to the account while it works there, with
-- the tasks above them and below them ("reach") or only the assigned ones.
create or replace function public.task_assigned_of(_user uuid)
returns table (task_id uuid, milestone_id uuid, direct boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive mine as (
    select t.id, t.parent_task_id, t.milestone_id
    from public.tasks t
    where t.assignee_id = _user
      and t.user_id <> _user
      and public.space_member_of(t.user_id, _user)
  ),
  up (id, parent_task_id) as (
    select p.id, p.parent_task_id
    from public.tasks p
    join mine on p.id = mine.parent_task_id
    union
    select p.id, p.parent_task_id
    from public.tasks p
    join up on p.id = up.parent_task_id
  ),
  down (id) as (
    select c.id from public.tasks c join mine on c.parent_task_id = mine.id
    union
    select c.id from public.tasks c join down on c.parent_task_id = down.id
  )
  select mine.id, mine.milestone_id, true from mine
  union
  select t.id, t.milestone_id, false
  from public.tasks t
  where (t.id in (select up.id from up) or t.id in (select down.id from down))
    and t.id not in (select mine.id from mine);
$$;
revoke execute on function public.task_assigned_of(uuid) from public, anon, authenticated;

create or replace function public.task_reach()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then '{}'::uuid[] else coalesce(array(
    select r.task_id from public.task_assigned_of(auth.uid()) r
  ), '{}') end;
$$;
revoke execute on function public.task_reach() from public, anon;
grant execute on function public.task_reach() to authenticated, service_role;

create or replace function public.task_mine()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then '{}'::uuid[] else coalesce(array(
    select r.task_id from public.task_assigned_of(auth.uid()) r where r.direct
  ), '{}') end;
$$;
revoke execute on function public.task_mine() from public, anon;
grant execute on function public.task_mine() to authenticated, service_role;

create or replace function public.milestone_assigned()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then '{}'::uuid[] else coalesce(array(
    select distinct r.milestone_id from public.task_assigned_of(auth.uid()) r where r.direct
  ), '{}') end;
$$;
revoke execute on function public.milestone_assigned() from public, anon;
grant execute on function public.milestone_assigned() to authenticated, service_role;

-- Whether the signed-in account changes the milestone and its tasks.
create or replace function public.milestone_can_edit(_milestone uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() is not null and exists (
      select 1 from public.milestones m
      where m.id = _milestone
        and (
          m.user_id = auth.uid()
          or exists (
            select 1 from public.milestone_reach_of(auth.uid()) r
            where r.milestone_id = m.id and r.can_edit
          )
        )
    ),
    false
  );
$$;
revoke execute on function public.milestone_can_edit(uuid) from public, anon;
grant execute on function public.milestone_can_edit(uuid) to authenticated, service_role;

-- The signed-in account's place at a milestone, for the screen:
--   role       owner (of the space) | editor | viewer | assignee (only own tasks) | null
--   can_share  the owner of the space, or the author with the right to change milestones
create or replace function public.milestone_my_role(_milestone uuid)
returns table (role text, can_share boolean, company_access text, author boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with r as (
    select x.can_edit from public.milestone_reach_of(auth.uid()) x where x.milestone_id = _milestone
  )
  select
    case
      when m.user_id = auth.uid() then 'owner'
      when exists (select 1 from r where r.can_edit) then 'editor'
      when exists (select 1 from r) then 'viewer'
      when _milestone = any (public.milestone_assigned()) then 'assignee'
    end,
    m.user_id = auth.uid()
      or (m.created_by = auth.uid() and public.has_permission(m.user_id, 'milestones', 'update')),
    m.company_access,
    m.created_by = auth.uid()
  from public.milestones m
  where m.id = _milestone
    and auth.uid() is not null
    and public.is_space_member(m.user_id);
$$;
revoke execute on function public.milestone_my_role(uuid) from public, anon;
grant execute on function public.milestone_my_role(uuid) to authenticated;

-- Whether _user may be given a task of _space: a member of it, asked by a
-- member (or by the server).
create or replace function public.task_assignee_valid(_space uuid, _user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.space_member_of(_space, _user)
      and (auth.uid() is null or public.is_space_member(_space)),
    false
  );
$$;
revoke execute on function public.task_assignee_valid(uuid, uuid) from public, anon;
grant execute on function public.task_assignee_valid(uuid, uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Guards
-- -----------------------------------------------------------------------------

-- The author and the company access of a new milestone come from the
-- database; afterwards only the sharing functions change the access.
create or replace function public.milestones_sharing_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
      new.company_access := coalesce(
        (select us.milestone_default_access from public.user_settings us where us.user_id = new.user_id),
        'viewer'
      );
    end if;
    return new;
  end if;
  new.created_by := old.created_by;
  if new.company_access is distinct from old.company_access
     and coalesce(current_setting('gradus.milestone_sharing', true), '') <> 'on' then
    new.company_access := old.company_access;
  end if;
  return new;
end;
$$;
revoke execute on function public.milestones_sharing_guard() from public, anon, authenticated;

create trigger milestones_sharing_guard before insert or update on public.milestones
  for each row execute function public.milestones_sharing_guard();

-- The assignee: a member of the space; who assigned and when is stamped here.
-- An account that does not edit the milestone (an assignee of the task)
-- changes only the status, the description and the due date of it.
-- Runs as the caller; the checks it needs are SECURITY DEFINER functions.
create or replace function public.tasks_assignee_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _unassign boolean := coalesce(current_setting('gradus.tasks_unassign', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if new.assignee_id is not null then
      if not public.task_assignee_valid(new.user_id, new.assignee_id) then
        raise exception 'task_assignee_invalid' using errcode = 'P0001';
      end if;
      new.assigned_by := _uid;
      new.assigned_at := now();
    else
      new.assigned_by := null;
      new.assigned_at := null;
    end if;
    return new;
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    if new.assignee_id is not null and not public.task_assignee_valid(new.user_id, new.assignee_id) then
      raise exception 'task_assignee_invalid' using errcode = 'P0001';
    end if;
    new.assigned_by := case when new.assignee_id is null then null else _uid end;
    new.assigned_at := case when new.assignee_id is null then null else now() end;
  else
    new.assigned_by := old.assigned_by;
    new.assigned_at := old.assigned_at;
  end if;

  if _uid is not null and not _unassign and _uid <> new.user_id
     and not public.milestone_can_edit(new.milestone_id) then
    if new.milestone_id is distinct from old.milestone_id
       or new.parent_task_id is distinct from old.parent_task_id
       or new.position is distinct from old.position
       or new.title is distinct from old.title
       or new.assignee_id is distinct from old.assignee_id
       or new.user_id is distinct from old.user_id
       or new.template_id is distinct from old.template_id then
      raise exception 'task_assignee_only' using errcode = 'P0001';
    end if;
    -- Status goes up and down the tree on its own; the rest only on one's own task.
    if (new.description is distinct from old.description or new.due_date is distinct from old.due_date)
       and old.assignee_id is distinct from _uid then
      raise exception 'task_assignee_only' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.tasks_assignee_guard() from public, anon;

create trigger tasks_assignee_guard before insert or update on public.tasks
  for each row execute function public.tasks_assignee_guard();

-- A done parent or milestone reopens even when the account may change only
-- its own task (the assignee): the same bodies, with the definer's rights.
create or replace function public.tasks_reopen_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_task_id is not null and new.status <> 'done'
     and (tg_op = 'INSERT'
          or old.status = 'done'
          or old.parent_task_id is distinct from new.parent_task_id) then
    update public.tasks
    set status = 'in_progress'
    where id = new.parent_task_id and status = 'done';
  end if;
  return new;
end;
$$;
revoke execute on function public.tasks_reopen_parent() from public, anon, authenticated;

create or replace function public.tasks_reopen_milestone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'done' and (tg_op = 'INSERT' or old.status = 'done') then
    update public.milestones
    set status = 'active'
    where id = new.milestone_id and status = 'completed';
  end if;
  return new;
end;
$$;
revoke execute on function public.tasks_reopen_milestone() from public, anon, authenticated;

-- Leaving or being removed from a company frees the person's open tasks there.
create or replace function public.memberships_tasks_unassign()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'worker' and old.status = 'active' and new.status in ('left', 'removed') then
    perform set_config('gradus.tasks_unassign', 'on', true);
    update public.tasks
    set assignee_id = null
    where user_id = new.space_id and assignee_id = new.user_id and status <> 'done';
    perform set_config('gradus.tasks_unassign', '', true);
  end if;
  return new;
end;
$$;
revoke execute on function public.memberships_tasks_unassign() from public, anon, authenticated;

create trigger memberships_tasks_unassign after update of status on public.memberships
  for each row execute function public.memberships_tasks_unassign();

-- -----------------------------------------------------------------------------
-- 5. Row level security: by the milestone, not only by the section
-- -----------------------------------------------------------------------------

drop policy if exists milestones_select_workspace on public.milestones;
drop policy if exists milestones_insert_workspace on public.milestones;
drop policy if exists milestones_update_workspace on public.milestones;
drop policy if exists milestones_delete_workspace on public.milestones;

create policy milestones_select_workspace on public.milestones for select to authenticated
  using (
    (select auth.uid()) = user_id
    or id = any ((select public.milestone_reach('view'))::uuid[])
    or id = any ((select public.milestone_assigned())::uuid[])
    -- The row the account has just made (RETURNING of its insert).
    or (created_by = (select auth.uid())
        and user_id = any ((select public.section_spaces('milestones', 'view'))::uuid[]))
  );
create policy milestones_insert_workspace on public.milestones for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    or user_id = any ((select public.section_spaces('milestones', 'edit'))::uuid[])
  );
create policy milestones_update_workspace on public.milestones for update to authenticated
  using (
    (select auth.uid()) = user_id
    or id = any ((select public.milestone_reach('edit'))::uuid[])
  )
  with check (
    (select auth.uid()) = user_id
    or user_id = any ((select public.section_spaces('milestones', 'edit'))::uuid[])
  );
create policy milestones_delete_workspace on public.milestones for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or id = any ((select public.milestone_reach('edit'))::uuid[])
  );

drop policy if exists tasks_select_workspace on public.tasks;
drop policy if exists tasks_insert_workspace on public.tasks;
drop policy if exists tasks_update_workspace on public.tasks;
drop policy if exists tasks_delete_workspace on public.tasks;

create policy tasks_select_workspace on public.tasks for select to authenticated
  using (
    (select auth.uid()) = user_id
    or milestone_id = any ((select public.milestone_reach('view'))::uuid[])
    or id = any ((select public.task_reach())::uuid[])
  );
create policy tasks_insert_workspace on public.tasks for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    or milestone_id = any ((select public.milestone_reach('edit'))::uuid[])
  );
create policy tasks_update_workspace on public.tasks for update to authenticated
  using (
    (select auth.uid()) = user_id
    or milestone_id = any ((select public.milestone_reach('edit'))::uuid[])
    or id = any ((select public.task_mine())::uuid[])
  )
  with check (
    (select auth.uid()) = user_id
    or milestone_id = any ((select public.milestone_reach('edit'))::uuid[])
    or id = any ((select public.task_mine())::uuid[])
  );
create policy tasks_delete_workspace on public.tasks for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or milestone_id = any ((select public.milestone_reach('edit'))::uuid[])
  );

alter table public.milestone_shares enable row level security;
create policy milestone_shares_select on public.milestone_shares for select to authenticated
  using (
    (select auth.uid()) = space_id
    or milestone_id = any ((select public.milestone_reach('view'))::uuid[])
  );
revoke all on public.milestone_shares from anon, authenticated;
grant select on public.milestone_shares to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Sharing
-- -----------------------------------------------------------------------------

-- Shares a milestone with the whole company (_target_kind 'space'), a member
-- or a group of the company, or changes such a share. Only the owner of the
-- space or the author with the right to change milestones.
-- Errors: milestone_share_denied, milestone_share_target, not_found, read_only.
create or replace function public.milestone_share_set(
  _milestone uuid,
  _target_kind text,
  _target uuid,
  _role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _m public.milestones;
begin
  select * into _m from public.milestones where id = _milestone;
  if _uid is null or _m.id is null or not public.is_space_member(_m.user_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not (_m.user_id = _uid
          or (_m.created_by = _uid and public.has_permission(_m.user_id, 'milestones', 'update'))) then
    raise exception 'milestone_share_denied' using errcode = 'P0001';
  end if;
  if _role not in ('viewer', 'editor') or _target_kind not in ('space', 'member', 'group') then
    raise exception 'milestone_share_target' using errcode = 'P0001';
  end if;
  if public.workspace_read_only(_m.user_id) then
    raise exception 'read_only' using errcode = 'P0001';
  end if;

  if _target_kind = 'space' then
    perform set_config('gradus.milestone_sharing', 'on', true);
    update public.milestones set company_access = _role where id = _milestone;
    perform set_config('gradus.milestone_sharing', '', true);
    return;
  end if;

  if _target is null then
    raise exception 'milestone_share_target' using errcode = 'P0001';
  end if;
  if _target_kind = 'member' then
    -- The owner of the space and the author have it anyway.
    if not public.space_member_of(_m.user_id, _target) or _target = _m.user_id then
      raise exception 'milestone_share_target' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.worker_groups g where g.id = _target and g.owner_id = _m.user_id) then
    raise exception 'milestone_share_target' using errcode = 'P0001';
  end if;

  insert into public.milestone_shares (space_id, milestone_id, target_kind, target_user_id, group_id, role, created_by)
  values (
    _m.user_id, _milestone, _target_kind,
    case when _target_kind = 'member' then _target end,
    case when _target_kind = 'group' then _target end,
    _role, _uid
  )
  on conflict (milestone_id, target_kind, coalesce(target_user_id, group_id))
  do update set role = excluded.role;
end;
$$;
revoke execute on function public.milestone_share_set(uuid, text, uuid, text) from public, anon;
grant execute on function public.milestone_share_set(uuid, text, uuid, text) to authenticated;

-- Removes a share; without _share the whole company's access (= none).
create or replace function public.milestone_share_remove(_milestone uuid, _share uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _m public.milestones;
begin
  select * into _m from public.milestones where id = _milestone;
  if _uid is null or _m.id is null or not public.is_space_member(_m.user_id) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not (_m.user_id = _uid
          or (_m.created_by = _uid and public.has_permission(_m.user_id, 'milestones', 'update'))) then
    raise exception 'milestone_share_denied' using errcode = 'P0001';
  end if;
  if public.workspace_read_only(_m.user_id) then
    raise exception 'read_only' using errcode = 'P0001';
  end if;
  if _share is null then
    perform set_config('gradus.milestone_sharing', 'on', true);
    update public.milestones set company_access = 'none' where id = _milestone;
    perform set_config('gradus.milestone_sharing', '', true);
  else
    delete from public.milestone_shares where id = _share and milestone_id = _milestone;
  end if;
end;
$$;
revoke execute on function public.milestone_share_remove(uuid, uuid) from public, anon;
grant execute on function public.milestone_share_remove(uuid, uuid) to authenticated;

-- Who has access to a milestone, for the people who see it, in the shape of
-- note_access_list (the same dialog shows both):
--   entry 'owner'   the owner of the space
--   entry 'author'  the author, when somebody else
--   entry 'share'   the whole company (target 'space', share_id null),
--                   a member or a group
-- Shares to people who no longer work there are left out.
create or replace function public.milestone_access_list(_milestone uuid)
returns table (
  entry text,
  source text,
  share_id uuid,
  target_kind text,
  user_id uuid,
  group_id uuid,
  name text,
  avatar_url text,
  member_count integer,
  role text,
  can_reshare boolean,
  created_by uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  _m public.milestones;
begin
  select * into _m from public.milestones where id = _milestone;
  if auth.uid() is null or _m.id is null or not exists (
    select 1 from public.milestone_my_role(_milestone) r where r.role is not null
  ) then
    return;
  end if;

  return query
  with people as (
    select a.user_id, a.name, a.avatar_url from public.active_members(_m.user_id) a
  )
  select 'owner', 'direct', null::uuid, 'member', _m.user_id, null::uuid,
    coalesce((select p.name from people p where p.user_id = _m.user_id), public.space_person_name(_m.user_id, _m.user_id)),
    (select p.avatar_url from people p where p.user_id = _m.user_id),
    null::integer, 'owner', false, null::uuid
  union all
  select 'author', 'direct', null::uuid, 'member', p.user_id, null::uuid,
    p.name, p.avatar_url, null::integer, 'editor', false, null::uuid
  from people p
  where _m.created_by is not null and _m.created_by <> _m.user_id and p.user_id = _m.created_by
  union all
  select 'share', 'direct', null::uuid, 'space', null::uuid, null::uuid, null::text, null::text,
    null::integer, _m.company_access, false, null::uuid
  where _m.company_access <> 'none'
  union all
  select 'share', 'direct', s.id, s.target_kind, s.target_user_id, s.group_id,
    case s.target_kind
      when 'member' then (select p.name from people p where p.user_id = s.target_user_id)
      else (select g.name from public.worker_groups g where g.id = s.group_id)
    end,
    case when s.target_kind = 'member'
      then (select p.avatar_url from people p where p.user_id = s.target_user_id) end,
    case when s.target_kind = 'group' then (
      select count(*) from public.worker_group_members gm
      join public.workers w on w.id = gm.worker_id and w.status = 'active' and w.user_id is not null
      where gm.group_id = s.group_id)::integer end,
    s.role, false, s.created_by
  from public.milestone_shares s
  where s.milestone_id = _milestone
    and (s.target_kind <> 'member' or exists (select 1 from people p where p.user_id = s.target_user_id));
end;
$$;
revoke execute on function public.milestone_access_list(uuid) from public, anon;
grant execute on function public.milestone_access_list(uuid) to authenticated;

-- The e-mail of a member of the active company, for "assign to
-- someone@example.com" (Grady, the connector): their account id or nothing.
create or replace function public.space_member_by_email(_space uuid, _email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.user_id
  from public.active_members(_space) a
  join auth.users u on u.id = a.user_id
  where public.is_space_member(_space)
    and lower(btrim(coalesce(_email, ''))) <> ''
    and (
      lower(u.email) = lower(btrim(_email))
      or exists (
        select 1 from public.workers w
        where w.owner_id = _space and w.user_id = a.user_id and w.status = 'active'
          and lower(w.email) = lower(btrim(_email))
      )
    )
  limit 1;
$$;
revoke execute on function public.space_member_by_email(uuid, text) from public, anon;
grant execute on function public.space_member_by_email(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. move_task(): the milestone decides, not only the section.
--    Body as in 20261101090000_move_task.sql, with milestone_can_edit().
-- -----------------------------------------------------------------------------

create or replace function public.move_task(_task_id uuid, _parent_id uuid, _position integer)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _task public.tasks;
  _parent public.tasks;
  _old_parent uuid;
  _siblings uuid[];
  _index integer;
begin
  if _uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;

  select * into _task from public.tasks where id = _task_id;
  if not found then
    raise exception 'task_not_found' using errcode = 'no_data_found';
  end if;
  if not (_task.user_id = _uid or public.milestone_can_edit(_task.milestone_id)) then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tasks_tree:' || _task.milestone_id::text, 0));
  select * into _task from public.tasks where id = _task_id for update;
  if not found then
    raise exception 'task_not_found' using errcode = 'no_data_found';
  end if;
  _old_parent := _task.parent_task_id;

  if _parent_id is not null then
    select * into _parent from public.tasks where id = _parent_id;
    if not found
      or _parent.user_id <> _task.user_id
      or _parent.milestone_id <> _task.milestone_id
    then
      raise exception 'task_parent_invalid' using errcode = 'check_violation';
    end if;
  end if;

  select coalesce(array_agg(t.id order by t.position, t.created_at, t.id), '{}')
  into _siblings
  from public.tasks t
  where t.milestone_id = _task.milestone_id
    and t.parent_task_id is not distinct from _parent_id
    and t.id <> _task_id;
  _index := least(greatest(coalesce(_position, 0), 0), cardinality(_siblings));
  _siblings := _siblings[1:_index] || _task_id || _siblings[_index + 1:];

  if _old_parent is distinct from _parent_id then
    update public.tasks set parent_task_id = _parent_id where id = _task_id;
  end if;

  update public.tasks t
  set position = s.ord - 1
  from unnest(_siblings) with ordinality as s(id, ord)
  where t.id = s.id and t.position <> s.ord - 1;

  if _old_parent is distinct from _parent_id then
    update public.tasks t
    set position = s.ord - 1
    from (
      select o.id, row_number() over (order by o.position, o.created_at, o.id) as ord
      from public.tasks o
      where o.milestone_id = _task.milestone_id
        and o.parent_task_id is not distinct from _old_parent
    ) s
    where t.id = s.id and t.position <> s.ord - 1;
  end if;
end;
$$;
revoke execute on function public.move_task(uuid, uuid, integer) from public, anon;
grant execute on function public.move_task(uuid, uuid, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Rewards: a task's reward is its assignee's, otherwise whoever ticks it off.
--    Body as in 20261205090000_reward_event_rules.sql.
-- -----------------------------------------------------------------------------

create or replace function public.reward_sync_task(_id uuid, _space uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _task public.tasks;
  _zone text;
  _worker uuid;
begin
  select * into _task from public.tasks where id = _id;
  if _task.id is null then
    perform public.reward_reconcile(_space, 'task', _id, '{}', 'drop_planned');
    return;
  end if;
  if _task.status <> 'done' then
    perform public.reward_reconcile(_task.user_id, 'task', _id, '{}', 'sync');
    return;
  end if;
  _zone := public.reward_zone(_task.user_id);
  _worker := public.reward_worker_of(_task.user_id, coalesce(_task.assignee_id, _task.completed_by));
  perform public.reward_reconcile(
    _task.user_id, 'task', _id,
    public.reward_task_wishes_for(
      'task', _worker, _worker,
      true,
      coalesce(_task.completed_at, now()),
      _task.due_date is null or (coalesce(_task.completed_at, now()) at time zone _zone)::date <= _task.due_date,
      _task.reward_amount, _task.reward_currency, _task.title, '{}'::jsonb),
    'sync');
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. The company tree counts a person's assigned milestone tasks as well.
--    Body as in 20261122090000_deal_assignees.sql.
-- -----------------------------------------------------------------------------

create or replace function public.company_tree()
returns table (
  id uuid,
  name text,
  job_title text,
  status public.worker_status,
  manager_id uuid,
  user_id uuid,
  avatar_url text,
  display_name text,
  open_tasks integer,
  open_deals integer,
  group_ids uuid[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select v.id from public.company_visible_worker_ids() v (id)
  )
  select
    w.id,
    w.name,
    w.job_title,
    w.status,
    case when w.manager_id in (select visible.id from visible) then w.manager_id end,
    w.user_id,
    coalesce(w.avatar_url, p.avatar_url),
    p.display_name,
    (
      (select count(*) from public.worker_tasks t
       where t.worker_id = w.id and t.owner_id = w.owner_id and t.status <> 'done')
      + case when w.user_id is null then 0 else (
          select count(*) from public.crm_tasks c
          where c.user_id = w.owner_id and c.assignee_id = w.user_id and c.status = 'open'
        ) + (
          select count(*) from public.tasks mt
          where mt.user_id = w.owner_id and mt.assignee_id = w.user_id and mt.status <> 'done'
        ) end
    )::integer,
    case when w.user_id is null then 0 else (
      select count(*) from public.deal_assignees a
      join public.deals d on d.id = a.deal_id
      join public.pipeline_stages s on s.id = d.stage_id
      where a.assignee_id = w.user_id and d.user_id = w.owner_id
        and not s.is_won and not s.is_lost
    ) end::integer,
    coalesce(
      array(
        select m.group_id from public.worker_group_members m
        where m.worker_id = w.id order by m.created_at, m.group_id
      ),
      '{}'
    )
  from public.workers w
  left join public.profiles p on p.id = w.user_id
  where w.id in (select visible.id from visible)
  order by w.name, w.created_at
  limit 500;
$$;
revoke execute on function public.company_tree() from public, anon;
grant execute on function public.company_tree() to authenticated;

-- -----------------------------------------------------------------------------
-- 10. Analytics: assigning, sharing and weekly milestones (src/lib/analytics/events.ts)
-- -----------------------------------------------------------------------------

insert into public.analytics_event_catalog (event, section, active) values
  ('task_assigned', 'milestones', true),
  ('milestone_shared', 'milestones', true),
  ('milestone_share_removed', 'milestones', true),
  ('milestone_default_access_set', 'milestones', true),
  ('milestone_week_created', 'milestones', true),
  ('milestone_tasks_filtered', 'milestones', true)
on conflict (event) do nothing;

-- -----------------------------------------------------------------------------
-- 11. Search ranks only the milestones and tasks the account sees (34.1).
--     Body as in 20261227090100_deal_history_entries.sql; an assignee finds
--     their tasks without the Milestones right.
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
-- 12. "Try it" of the reward plan reads a task as the assignee's (34.1).
--     Body as in 20261223090000_k32_chat_rewards_feedback_faq.sql.
-- -----------------------------------------------------------------------------

create or replace function public.reward_history(_worker uuid, _days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _space uuid;
  _account uuid;
  _since timestamptz;
  _zone text;
  _owner boolean;
  _contacts boolean;
  _pipeline boolean;
  _calendar boolean;
  _finance boolean;
  _out jsonb := '[]'::jsonb;
begin
  select p.space_id, p.account_id into _space, _account from public.reward_person(_worker) p;
  if _space is null or not public.reward_can_manage(_space, _worker) then
    raise exception 'reward_forbidden' using errcode = 'insufficient_privilege';
  end if;
  _since := now() - make_interval(days => least(greatest(coalesce(_days, 30), 1), 90));
  _zone := public.reward_zone(_space);
  _owner := _space = auth.uid();
  _contacts := _owner or public.has_section_access(_space, 'contacts', 'view')
    or public.has_section_access(_space, 'cold_calling', 'view');
  _pipeline := _owner or public.has_section_access(_space, 'pipeline', 'view');
  _calendar := _owner or public.has_section_access(_space, 'calendar', 'view');
  _finance := _owner or public.has_section_access(_space, 'finance', 'view');

  -- Hours and the month need no account.
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'time.hour', 'at', s.ended_at, 'source_kind', 'work_session',
      'source_id', s.id, 'subject_id', null, 'did', true, 'on_record', true,
      'units', round(extract(epoch from s.ended_at - s.started_at) / 3600.0, 4)))
    from (select * from public.work_sessions s
          where s.worker_id = _worker and s.ended_at >= _since order by s.ended_at limit 1000) s
  ), '[]'::jsonb);
  _out := _out || jsonb_build_array(jsonb_build_object('event', 'time.month', 'at', now(),
    'source_kind', 'month', 'source_id', md5(_worker::text || to_char(now(), 'YYYY-MM'))::uuid,
    'subject_id', null, 'did', true, 'on_record', true));
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'task.done', 'at', t.completed_at, 'source_kind', 'worker_task',
      'source_id', t.id, 'subject_id', t.id, 'did', true, 'on_record', true, 'task_kind', 'worker_task',
      'on_time', t.due_date is null or (t.completed_at at time zone _zone)::date <= t.due_date,
      'priced', t.reward_amount is not null, 'price', t.reward_amount, 'price_currency', t.reward_currency,
      'note', t.title))
    from (select * from public.worker_tasks t
          where t.worker_id = _worker and t.status = 'done' and t.completed_at >= _since
          order by t.completed_at limit 1000) t
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'milestone.done', 'at', m.completed_at, 'source_kind', 'milestone',
      'source_id', m.id, 'subject_id', m.id, 'did', false, 'on_record', true, 'note', m.title))
    from (select * from public.milestones m
          where m.user_id = _space and m.reward_worker_id = _worker and m.status = 'completed'
            and m.completed_at >= _since order by m.completed_at limit 1000) m
  ), '[]'::jsonb);
  if _account is null then
    return _out;
  end if;

  -- Cold Calling: moves of contacts the worker moved (and their moves back), meetings from calls.
  _out := _out || coalesce((
    select jsonb_agg(x order by x ->> 'at')
    from (
      select jsonb_build_object('event', 'contact.moved', 'at', m.created_at, 'source_kind', 'contact_move',
        'source_id', m.id, 'subject_id', m.contact_id, 'did', m.actor_id = _account,
        'on_record', m.actor_id = _account, 'from_id', m.from_table_id, 'to_id', m.to_table_id,
        'tags', to_jsonb(c.tags),
        'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                  nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end) as x
      from public.contact_table_moves m
      join public.contacts c on c.id = m.contact_id
      where m.user_id = _space and m.created_at >= _since and m.source is distinct from 'scheduler'
        and m.contact_id in (
          select m2.contact_id from public.contact_table_moves m2
          where m2.user_id = _space and m2.actor_id = _account and m2.created_at >= _since)
      order by m.created_at
      limit 1000
    ) q
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'meeting.booked', 'at', m.created_at, 'source_kind', 'contact_move',
        'source_id', m.id, 'subject_id', m.contact_id, 'via', 'calls',
        'did', m.actor_id = _account, 'on_record', m.actor_id = _account,
        'undo', coalesce(tf.system_key = 'meeting_scheduled', false) and tt.system_key is distinct from 'meeting_scheduled',
        'tags', to_jsonb(c.tags),
        'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                  nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end) as x
      from public.contact_table_moves m
      join public.contacts c on c.id = m.contact_id
      left join public.contact_tables tf on tf.id = m.from_table_id
      left join public.contact_tables tt on tt.id = m.to_table_id
      where m.user_id = _space and m.created_at >= _since and m.source is distinct from 'scheduler'
        and (tt.system_key = 'meeting_scheduled' or tf.system_key = 'meeting_scheduled')
        and m.contact_id in (
          select m2.contact_id from public.contact_table_moves m2
          where m2.user_id = _space and m2.actor_id = _account and m2.created_at >= _since)
      order by m.created_at
      limit 1000
    ) q
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'call.logged', 'at', a.created_at, 'source_kind', 'activity',
      'source_id', a.id, 'subject_id', a.contact_id, 'did', true, 'on_record', true, 'tags', to_jsonb(c.tags),
      'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end))
    from (select * from public.contact_activities a
          where a.user_id = _space and a.actor_id = _account and a.type = 'call' and a.created_at >= _since
          order by a.created_at limit 1000) a
    join public.contacts c on c.id = a.contact_id
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'contact.created', 'at', c.created_at, 'source_kind', 'contact',
      'source_id', c.id, 'subject_id', c.id, 'did', true, 'on_record', true, 'tags', to_jsonb(c.tags),
      'has_phone', nullif(btrim(coalesce(c.phone, '')), '') is not null,
      'has_email', nullif(btrim(coalesce(c.email, '')), '') is not null,
      'note', case when _contacts then coalesce(nullif(btrim(c.company_name), ''),
                nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) end))
    from (select * from public.contacts c
          where c.user_id = _space and c.created_by = _account and c.created_at >= _since
            and not c.is_demo and c.deleted_at is null
          order by c.created_at limit 1000) c
  ), '[]'::jsonb);

  -- Meetings: the scheduler, the calendar.
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'meeting.booked', 'at', b.confirmed_at, 'source_kind', 'booking',
          'source_id', b.id, 'subject_id', b.id, 'via', 'scheduler', 'did', true, 'on_record', true,
          'note', case when _calendar then b.guest_company end) as x
      from public.bookings b
      where b.space_id = _space and b.host_user_id = _account and b.status = 'confirmed'
        and b.confirmed_at >= _since
      union all
      select jsonb_build_object('event', 'booking.received', 'at', b.created_at, 'source_kind', 'booking',
          'source_id', b.id, 'subject_id', b.id, 'did', true, 'on_record', true,
          'note', case when _calendar then b.guest_company end)
      from public.bookings b
      where b.space_id = _space and b.host_user_id = _account and b.status in ('pending', 'confirmed')
        and b.created_at >= _since
      union all
      select jsonb_build_object('event', 'meeting.held', 'at', b.ends_at, 'source_kind', 'booking',
          'source_id', b.id, 'subject_id', b.id, 'via', 'scheduler', 'did', true, 'on_record', true,
          'note', case when _calendar then b.guest_company end)
      from public.bookings b
      where b.space_id = _space and b.host_user_id = _account and b.status = 'confirmed'
        and b.no_show_at is null and b.ends_at >= _since and b.ends_at < now()
      union all
      select jsonb_build_object('event', 'meeting.booked', 'at', e.created_at, 'source_kind', 'calendar_event',
          'source_id', e.id, 'subject_id', coalesce(e.contact_id, e.id), 'via', 'calendar',
          'did', true, 'on_record', true, 'note', case when _calendar and not e.private then e.title end)
      from public.calendar_events e
      where e.user_id = _space and e.actor_id = _account and e.kind = 'meeting' and e.source = 'manual'
        and not e.is_demo and e.created_at >= _since
      union all
      select jsonb_build_object('event', 'meeting.held', 'at', coalesce(e.ends_at, e.starts_at + interval '1 hour'),
          'source_kind', 'calendar_event', 'source_id', e.id, 'subject_id', e.id, 'via', 'calendar',
          'did', true, 'on_record', true, 'note', case when _calendar and not e.private then e.title end)
      from public.calendar_events e
      where e.user_id = _space and e.actor_id = _account and e.kind = 'meeting'
        and e.source in ('manual', 'contact_move') and not e.is_demo and not e.all_day
        and coalesce(e.ends_at, e.starts_at + interval '1 hour') >= _since
        and coalesce(e.ends_at, e.starts_at + interval '1 hour') < now()
      limit 1000
    ) q
  ), '[]'::jsonb);

  -- Pipeline: moves between stages, deals won and lost.
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'deal.moved', 'at', e.occurred_at, 'source_kind', 'deal_event',
          'source_id', e.id, 'subject_id', d.id, 'did', e.actor_id = _account,
          'on_record', _account = any (public.reward_deal_people(d.id)),
          'from_id', e.payload ->> 'from_stage_id', 'to_id', e.payload ->> 'to_stage_id',
          'value', coalesce(d.value, 0), 'currency', d.currency,
          'note', case when _pipeline then d.title end) as x
      from public.deal_events e
      join public.deals d on d.id = e.deal_id
      where e.user_id = _space and e.kind = 'stage' and e.occurred_at >= _since and not d.is_demo
        and (e.actor_id = _account or _account = any (public.reward_deal_people(d.id)))
      order by e.occurred_at
      limit 1000
    ) q
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object(
          'event', case when d.won_at is not null then 'deal.won' else 'deal.lost' end,
          'at', coalesce(d.won_at, d.lost_at), 'source_kind', 'deal', 'source_id', d.id, 'subject_id', d.id,
          'did', coalesce((
            select e.actor_id = _account from public.deal_events e
            where e.deal_id = d.id and e.kind = 'stage'
              and coalesce((e.payload ->> case when d.won_at is not null then 'won' else 'lost' end)::boolean, false)
            order by e.occurred_at desc limit 1), d.created_by = _account),
          'on_record', _account = any (public.reward_deal_people(d.id)),
          'value', coalesce(d.value, 0), 'currency', d.currency,
          'note', case when _pipeline then d.title end) as x
      from public.deals d
      where d.user_id = _space and not d.is_demo
        and coalesce(d.won_at, d.lost_at) >= _since
      order by coalesce(d.won_at, d.lost_at)
      limit 1000
    ) q
    where (x ->> 'did')::boolean or (x ->> 'on_record')::boolean
  ), '[]'::jsonb);

  -- Tasks: sales tasks (the person it is for, whoever ticked it off), tasks of milestones.
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'task.done', 'at', t.completed_at, 'source_kind', 'crm_task',
      'source_id', t.id, 'subject_id', t.id, 'did', t.completed_by = _account,
      'on_record', t.assignee_id = _account, 'task_kind', 'crm_task',
      'on_time', date_trunc('minute', t.completed_at) <= date_trunc('minute', t.due_at),
      'priced', t.reward_amount is not null, 'price', t.reward_amount, 'price_currency', t.reward_currency,
      'note', t.title))
    from (select * from public.crm_tasks t
          where t.user_id = _space and t.status = 'done' and t.completed_at >= _since and not t.is_demo
            and (t.assignee_id = _account or t.completed_by = _account)
          order by t.completed_at limit 1000) t
  ), '[]'::jsonb);
  _out := _out || coalesce((
    select jsonb_agg(jsonb_build_object('event', 'task.done', 'at', t.completed_at, 'source_kind', 'task',
      'source_id', t.id, 'subject_id', t.id, 'did', true, 'on_record', true, 'task_kind', 'task',
      'on_time', t.due_date is null or (t.completed_at at time zone _zone)::date <= t.due_date,
      'priced', t.reward_amount is not null, 'price', t.reward_amount, 'price_currency', t.reward_currency,
      'note', t.title))
    from (select * from public.tasks t
          where t.user_id = _space and t.status = 'done'
            and coalesce(t.assignee_id, t.completed_by) = _account
            and t.completed_at >= _since and not t.is_demo
          order by t.completed_at limit 1000) t
  ), '[]'::jsonb);

  -- Invoices of the worker's deals (who issued one is not kept).
  _out := _out || coalesce((
    select jsonb_agg(x)
    from (
      select jsonb_build_object('event', 'invoice.issued', 'at', (i.issued_on + time '12:00') at time zone _zone,
          'source_kind', 'invoice', 'source_id', i.id, 'subject_id', i.id, 'did', false, 'on_record', true,
          'value', i.subtotal, 'currency', i.currency, 'note', case when _finance then i.number end) as x
      from public.invoices i
      where i.user_id = _space and i.kind = 'invoice' and i.cancelled_at is null and i.deal_id is not null
        and i.issued_on >= (_since at time zone _zone)::date
        and _account = any (public.reward_deal_people(i.deal_id))
      union all
      select jsonb_build_object('event', 'invoice.paid', 'at', (i.paid_on + time '12:00') at time zone _zone,
          'source_kind', 'invoice', 'source_id', i.id, 'subject_id', i.id, 'did', false, 'on_record', true,
          'value', i.subtotal, 'currency', i.currency, 'note', case when _finance then i.number end)
      from public.invoices i
      where i.user_id = _space and i.kind = 'invoice' and i.cancelled_at is null and i.deal_id is not null
        and i.paid_on >= (_since at time zone _zone)::date
        and _account = any (public.reward_deal_people(i.deal_id))
      limit 1000
    ) q
  ), '[]'::jsonb);
  return _out;
end;
$$;

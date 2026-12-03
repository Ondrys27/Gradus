-- =============================================================================
-- K34 review of step 34.1
--   * Ending a worker is allowed in a read-only space (CLAUDE.md, Tarify), but
--     memberships_tasks_unassign freed their open milestone tasks with an
--     update that enforce_workspace_writable refused, so the whole ending
--     failed with read_only as soon as the worker had an open assigned task.
--     In a read-only space nothing in the data changes: the tasks keep the
--     name, the person loses access at once anyway (task_assigned_of reads
--     only active members) and a later change of assignee is checked again.
--   * milestone_access_list (who has access, names of people and groups) is
--     for whoever sees the milestone through the company, a share or
--     authorship, not for an assignee who only reaches their own task.
-- Functions replaced with new bodies only.
-- =============================================================================

create or replace function public.memberships_tasks_unassign()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'worker' and old.status = 'active' and new.status in ('left', 'removed')
     and not public.workspace_read_only(new.space_id) then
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
    select 1 from public.milestone_my_role(_milestone) r where r.role in ('owner', 'editor', 'viewer')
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

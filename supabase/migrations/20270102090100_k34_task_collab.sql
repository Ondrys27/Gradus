-- =============================================================================
-- Review of phase 34 (K34): the collaboration layer of tasks (34.2), tightened.
--
--   * record_origin(): "through a connector" (mcp) only with a live connection
--     of the signed-in account (x-gradus-mcp-grant), as the activity log
--     already records it; a bare header "x-gradus-via: mcp" from a client is
--     an ordinary step in the app. The connected client's name always came
--     from the grant.
--   * task_comments_update: the author edits or deletes their own comment only
--     while they still see the task (a worker who left the company or lost
--     the milestone no longer changes the thread, nor mentions anybody in it).
--   * task_files_delete: one's own upload only while one is still a member of
--     the file's space (the owner of the space as before).
--   * task_notifications_visible(): the notifications whose task their reader
--     still sees, so an e-mail sent later (the morning digest) never names a
--     task the person lost in the meantime. Service role.
--
-- Replaces one function and two policies with new definitions, adds one
-- function. No data changes.
-- =============================================================================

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
    if _grant is null then
      -- No live connection of this account: not a connector's step.
      _via := 'app';
    else
      select left(g.client_name, 120) into _client from public.mcp_grants g where g.id = _grant;
    end if;
  end if;
  return query select _via, _client;
end;
$$;
revoke execute on function public.record_origin() from public, anon;
grant execute on function public.record_origin() to authenticated, service_role;

drop policy if exists task_comments_update on public.task_comments;
create policy task_comments_update on public.task_comments for update to authenticated
  using (
    author_id = (select auth.uid())
    and deleted_at is null
    and (
      space_id = (select auth.uid())
      or (
        space_id = any ((select public.member_spaces())::uuid[])
        and public.task_visible(task_kind, task_id)
      )
    )
  )
  with check (author_id = (select auth.uid()));

drop policy if exists "task_files_delete" on storage.objects;
create policy "task_files_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'task-files'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or (
        owner = auth.uid()
        and split_part(name, '/', 1) = any ((select public.member_spaces())::text[])
      )
    )
  );

/** Of the given task notifications, those whose reader still sees the task. Service role. */
create or replace function public.task_notifications_visible(_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id
  from public.account_notifications a
  where a.id = any (_ids[1:5000])
    and a.task_id is not null
    and public.task_visible_to(a.task_kind, a.task_id, a.user_id);
$$;
revoke execute on function public.task_notifications_visible(uuid[]) from public, anon, authenticated;
grant execute on function public.task_notifications_visible(uuid[]) to service_role;

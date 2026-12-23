-- =============================================================================
-- "Only their own contacts" (36.1) also where a worker reached someone else's
-- contact past the row policies (review K36):
--   * move_contact(): the worker moved a contact they do not see, by its id
--     (contact_table_entries_scope_guard knew only the tables of 32.1);
--   * deal_contacts: the links (with their note) of every deal were readable,
--     and putting someone else's contact on a deal the worker is on (also
--     through deals.contact_id, which the database copies into deal_contacts)
--     made that contact "theirs";
--   * contact_email_lookups: the websites of every looked-up contact were
--     readable, and a lookup could be queued for any contact of the company.
-- Everything applies only in companies where the account has "only their
-- own" (scope_own_contact_spaces()); every other worker sees and does
-- exactly what they did before. Additive: one function replaced with the
-- same signature, new policies and one new trigger.
-- =============================================================================

-- Body as in 20261221090000_worker_access_scopes.sql, plus "only their own contacts".
create or replace function public.contact_table_entries_scope_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _contact_tables uuid[];
  _move_tables uuid[];
  _found boolean := false;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null or auth.uid() = new.user_id then
    return new;
  end if;
  -- 36.1: a contact the worker does not see stays where it is.
  if new.user_id = any (public.scope_own_contact_spaces())
     and not public.contact_is_mine(old.contact_id) then
    raise exception 'contact_scope_denied' using errcode = '42501';
  end if;
  select s.contact_tables, s.move_tables, true
  into _contact_tables, _move_tables, _found
  from public.memberships m
  join public.worker_data_scopes s on s.worker_id = m.worker_id
  where m.user_id = auth.uid() and m.space_id = new.user_id
    and m.role = 'worker' and m.status = 'active';
  if not coalesce(_found, false) then
    return new;
  end if;
  if _contact_tables is not null and not (old.table_id = any (_contact_tables)) then
    raise exception 'contact_scope_denied' using errcode = '42501';
  end if;
  if new.table_id is distinct from old.table_id
     and _move_tables is not null
     and not (new.table_id = any (_move_tables)) then
    raise exception 'contact_move_denied' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.contact_table_entries_scope_guard() from public, anon, authenticated;

-- The contacts of a deal: only the worker's own ones are visible and only
-- their own can be put on a deal.
drop policy if exists deal_contacts_scope_own_select on public.deal_contacts;
create policy deal_contacts_scope_own_select on public.deal_contacts
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );
drop policy if exists deal_contacts_scope_own_insert on public.deal_contacts;
create policy deal_contacts_scope_own_insert on public.deal_contacts
  as restrictive for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );
drop policy if exists deal_contacts_scope_own_update on public.deal_contacts;
create policy deal_contacts_scope_own_update on public.deal_contacts
  as restrictive for update to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  )
  with check (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );

-- deals.contact_id is copied into deal_contacts by the database: the same rule.
drop policy if exists deals_scope_own_contacts_insert on public.deals;
create policy deals_scope_own_contacts_insert on public.deals
  as restrictive for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    or contact_id is null
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );
drop policy if exists deals_scope_own_contacts_write on public.deals;
create policy deals_scope_own_contacts_write on public.deals
  as restrictive for update to authenticated
  using (true)
  with check (
    (select auth.uid()) = user_id
    or contact_id is null
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );

-- E-mail lookups follow the contact.
drop policy if exists contact_email_lookups_scope_own_select on public.contact_email_lookups;
create policy contact_email_lookups_scope_own_select on public.contact_email_lookups
  as restrictive for select to authenticated
  using (
    (select auth.uid()) = user_id
    or not (user_id = any ((select public.scope_own_contact_spaces())::uuid[]))
    or public.contact_is_mine(contact_id)
  );

-- contact_email_lookups_enqueue() is a SECURITY DEFINER function: a contact
-- the worker does not see is skipped (not queued, not counted as queued).
create or replace function public.contact_email_lookups_scope_own()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and auth.uid() <> new.user_id
     and new.user_id = any (public.scope_own_contact_spaces())
     and not public.contact_is_mine(new.contact_id) then
    return null;
  end if;
  return new;
end;
$$;
revoke execute on function public.contact_email_lookups_scope_own() from public, anon, authenticated;

drop trigger if exists contact_email_lookups_scope_own on public.contact_email_lookups;
create trigger contact_email_lookups_scope_own
  before insert on public.contact_email_lookups
  for each row execute function public.contact_email_lookups_scope_own();

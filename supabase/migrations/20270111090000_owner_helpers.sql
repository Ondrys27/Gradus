-- 37.1: helpers for "the spaces this account owns", path B of docs/vic-firem.md.
--
-- No behaviour changes: nothing uses them yet. Steps 37.2 (policies) and 37.3
-- (functions) replace the owner check `auth.uid() = user_id` with them, guarded
-- by the equivalence test (src/lib/supabase/owner-equivalence.test.ts).

create or replace function public.owned_spaces()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then '{}'::uuid[] else array[auth.uid()] end
$$;
comment on function public.owned_spaces() is
  'Dnes jen vlastní účet; víc vlastních firem přes memberships přijde v kroku 4.';
revoke execute on function public.owned_spaces() from public, anon;
grant execute on function public.owned_spaces() to authenticated, service_role;

create or replace function public.is_space_owner(_space uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _space = auth.uid()
$$;
comment on function public.is_space_owner(uuid) is
  'Dnes jen vlastní účet; víc vlastních firem přes memberships přijde v kroku 4.';
revoke execute on function public.is_space_owner(uuid) from public, anon;
grant execute on function public.is_space_owner(uuid) to authenticated, service_role;

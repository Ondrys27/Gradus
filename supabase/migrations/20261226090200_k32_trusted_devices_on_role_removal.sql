-- =============================================================================
-- Review of phase 32 (K32): a removed administrator's trusted devices go too
--
-- admin_remove() deletes the role and ends the person's admin sessions, but
-- the trusted devices of step 32.4 stayed live. They were useless while the
-- role was gone (admin_session_touch checks the role first), yet the moment
-- the same account was invited back, a browser it trusted before would let
-- it in again without the code. Losing the owner or admin role now revokes
-- every live trusted device of the account in the same transaction.
-- Additive only: a new function and a new trigger, no data touched.
-- =============================================================================

create or replace function public.user_roles_revoke_trusted_devices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role in ('owner', 'admin')
     and not public.has_role(old.user_id, 'owner')
     and not public.has_role(old.user_id, 'admin') then
    update public.admin_trusted_devices
    set revoked_at = now()
    where user_id = old.user_id and revoked_at is null;
  end if;
  return old;
end;
$$;
revoke execute on function public.user_roles_revoke_trusted_devices() from public, anon, authenticated;

create trigger user_roles_revoke_trusted_devices
  after delete on public.user_roles
  for each row
  execute function public.user_roles_revoke_trusted_devices();

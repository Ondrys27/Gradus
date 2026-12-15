-- =============================================================================
-- The owner of the contacts made before 36.1 (one-off, its own migration so
-- the rest of 36.1 runs without it): the one who made the contact when they
-- still work in the company (or are its owner), else the owner of the space.
-- Until it runs, every rule reads the same thing from
-- coalesce(owner_id, created_by, user_id), so nobody sees anything else.
-- The triggers of contacts stay off for the one statement: it changes no
-- contact for its users (no new "updated", no reward, no history).
-- =============================================================================

alter table public.contacts disable trigger user;

update public.contacts c
set owner_id = case
  when c.created_by is not null and (
    c.created_by = c.user_id
    or exists (
      select 1 from public.memberships m
      where m.space_id = c.user_id and m.user_id = c.created_by
        and m.role = 'worker' and m.status = 'active'
    )
  ) then c.created_by
  else c.user_id
end
where c.owner_id is null;

alter table public.contacts enable trigger user;

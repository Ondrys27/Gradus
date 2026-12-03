-- =============================================================================
-- 34.4 · Every existing account gets a username, then it is required
-- =============================================================================
--
--   * Accounts without a username get one by the same rule as a new account
--     (username_generate of 20270101090000_username_for_everyone.sql: their
--     name, else their e-mail), the oldest accounts first, one at a time, so
--     no two get the same name. They are marked generated (the first change
--     is free) and Grady tells them once (username_notice_pending).
--   * Then profiles.username is NOT NULL. The unique index on
--     lower(username) (20260923120000_initial_schema.sql) keeps it unique
--     regardless of case; with no nulls left it covers every row.
--
-- Separate from the functions on purpose: the update fills existing rows,
-- NOT NULL needs it. No rows are deleted.

do $$
declare
  _row record;
begin
  perform pg_advisory_xact_lock(hashtext('public.profiles.username'));
  for _row in
    select p.id, p.display_name, u.raw_user_meta_data as meta, u.email
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.username is null
    order by p.created_at, p.id
  loop
    update public.profiles
    set username = public.username_generate(
          public.username_name_of(_row.display_name, coalesce(_row.meta, '{}'::jsonb)),
          _row.email,
          _row.id),
        username_generated = true,
        username_notice_pending = true
    where id = _row.id;
  end loop;
end;
$$;

alter table public.profiles alter column username set not null;

comment on column public.profiles.username is
  'The @username (34.4): every account has one from the start, unique regardless of case, a-z 0-9 _ ., 3–20 characters.';

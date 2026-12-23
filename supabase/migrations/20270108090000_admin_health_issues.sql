-- 36.8: what the daily summary says about a failing system (a missing
-- environment variable, a failed cron job…) is remembered, so an old problem
-- is not sent every day as if it were new: it says "since 4. 12." and after a
-- week only once a week, until it is fixed (the row goes) or snoozed.
-- Server only (admin client): no client policies, no grants.
create table public.admin_health_issues (
  -- A stable id of the problem, e.g. "env:INTEGRATIONS_ENCRYPTION_KEY".
  id text primary key check (id ~ '^[A-Za-z0-9_:.\-]{1,120}$'),
  first_seen_at timestamptz not null default now(),
  last_reported_at timestamptz,
  snoozed_until timestamptz
);
comment on table public.admin_health_issues is
  'Open problems from System health that the daily summary reported (36.8). Server only.';
alter table public.admin_health_issues enable row level security;
revoke all on table public.admin_health_issues from anon, authenticated;

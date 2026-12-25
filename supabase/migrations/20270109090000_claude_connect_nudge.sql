-- 36.9: the quiet card "Connect Gradus with Claude" on the dashboard.
-- It shows once, on the second day with the app open, to an account that
-- skipped the step of the first-login wizard and never connected a client;
-- a close hides it for good. Both moments are the account's own to write
-- (the profiles row already lets the owner update it), nothing else reads them.

alter table public.profiles
  add column if not exists mcp_nudge_shown_at timestamptz,
  add column if not exists mcp_nudge_dismissed_at timestamptz;

comment on column public.profiles.mcp_nudge_shown_at is
  'When the dashboard first showed "Connect Gradus with Claude" (36.9); shown only that day.';
comment on column public.profiles.mcp_nudge_dismissed_at is
  'When the account closed "Connect Gradus with Claude" for good (36.9).';

-- The one analytics event of the step, the card and the status (never names or contents).
insert into public.analytics_event_catalog (event, section, active) values
  ('claude_connect_nudge', 'onboarding', false)
on conflict (event) do nothing;

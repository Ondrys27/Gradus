-- 38.2: the window "Connect Gradus with your AI" after sign-up, after a new
-- company and after an accepted invite. One analytics event for it
-- (shown · client · step · opened · connected · extended · later · none),
-- never the names of clients or companies. Additive: one catalog row.

insert into public.analytics_event_catalog (event, section, active) values
  ('ai_connect', 'onboarding', false)
on conflict (event) do nothing;

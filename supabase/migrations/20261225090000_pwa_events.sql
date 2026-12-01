-- 32.5 Gradus as an app (PWA): the two events of the offer and the install.
-- Nothing else is stored: the offer's state lives on the device.
--   * pwa_prompt_shown: the bar "Add Gradus to your home screen" came on screen.
--   * pwa_installed: Gradus was installed (bar, guide, the browser, first start).

insert into public.analytics_event_catalog (event, section, active) values
  ('pwa_installed', 'platform', false),
  ('pwa_prompt_shown', 'platform', false)
on conflict (event) do nothing;

-- =============================================================================
-- Motion (35.2)
--   * user_settings.motion_level: how much the app moves. 'full' (the start
--     with the mark, the assembly of a page, counting numbers), 'reduced'
--     (fades and small motion only; also what the OS's "reduce motion" gives)
--     or 'off' (nothing moves).
--   * Replaces the switch animations_enabled in the settings; the column
--     stays and mirrors the choice (true = full), so celebrations and older
--     readers keep working. An account with animations_enabled = false and
--     no choice yet counts as 'reduced' (motion-preference.ts), so no backfill.
--   * Written by the user through the existing own-row policies of
--     user_settings; a setting, so it stays writable in read-only mode.
-- =============================================================================

alter table public.user_settings
  add column motion_level text not null default 'full'
  constraint user_settings_motion_level_check check (motion_level in ('full', 'reduced', 'off'));

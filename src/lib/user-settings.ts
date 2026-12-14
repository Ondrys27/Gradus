import type { Database } from "@/types/database";
import {
  DATE_FORMATS,
  DEFAULT_FORMAT_SETTINGS,
  NUMBER_FORMATS,
  TIME_FORMATS,
  WEEK_STARTS,
  type FormatSettings,
  type NumberFormatKey,
  type WeekStart,
} from "./format";
import { isValidTimeZone } from "./region";

/**
 * The settings the app loads at start; the search history (features/search), the
 * section guide's offers and seen sections (`/api/guide/prefs`, 30.8) and the person's
 * own menu (`/api/nav-prefs`, 30.9) and the generation's "Look for e-mails too"
 * (`/api/generate-contacts`, 31.3) and who sees a new milestone (34.1, the share
 * dialog of a milestone) and the e-mails about tasks (34.2, Settings → Notifications)
 * and how much the app moves (`/api/motion`, 35.2) are read on their own.
 */
export type UserSettings = Omit<
  Database["public"]["Tables"]["user_settings"]["Row"],
  | "recent_searches"
  | "recent_search_items"
  | "guide_offers"
  | "guide_seen"
  | "nav_prefs"
  | "generate_find_emails"
  | "milestone_default_access"
  | "task_email_mentions"
  | "task_email_other"
  | "motion_level"
>;
export type UserSettingsPatch = Partial<
  Pick<
    UserSettings,
    | "locale"
    | "timezone"
    | "country_code"
    | "currency"
    | "date_format"
    | "time_format"
    | "number_format"
    | "first_day_of_week"
    | "sound_enabled"
    | "animations_enabled"
    | "reengage_after_months"
    | "theme"
    | "custom_theme_id"
    | "theme_schedule"
    | "theme_override_until"
    | "jarvis_proactive"
    | "jarvis_frequency"
    | "jarvis_quiet_from"
    | "jarvis_quiet_to"
    | "cold_calling_deal_stage_id"
    | "sidebar_collapsed"
    | "chat_email_notifications"
    | "chat_sound"
    | "calendar_owner_sees_busy"
    | "show_online"
  >
>;

/** Columns the app reads; never `select *`. */
export const USER_SETTINGS_COLUMNS =
  "id, user_id, locale, timezone, country_code, currency, date_format, time_format, number_format, first_day_of_week, sound_enabled, animations_enabled, daily_call_goal, reengage_after_months, theme, custom_theme_id, theme_schedule, theme_override_until, jarvis_proactive, jarvis_frequency, jarvis_quiet_from, jarvis_quiet_to, cold_calling_deal_stage_id, sidebar_collapsed, chat_email_notifications, chat_sound, calendar_owner_sees_busy, show_online, created_at, updated_at" as const;

/** The database row is the source of truth; anything unknown falls back to the defaults. */
export function toFormatSettings(row: UserSettings | null | undefined): FormatSettings {
  if (!row) return DEFAULT_FORMAT_SETTINGS;
  const numberLocale =
    NUMBER_FORMATS[row.number_format as NumberFormatKey] ?? DEFAULT_FORMAT_SETTINGS.numberLocale;
  return {
    numberLocale,
    dateFormat: (DATE_FORMATS as readonly string[]).includes(row.date_format)
      ? row.date_format
      : DEFAULT_FORMAT_SETTINGS.dateFormat,
    timeFormat: (TIME_FORMATS as readonly string[]).includes(row.time_format)
      ? row.time_format
      : DEFAULT_FORMAT_SETTINGS.timeFormat,
    weekStartsOn: (WEEK_STARTS as readonly number[]).includes(row.first_day_of_week)
      ? (row.first_day_of_week as WeekStart)
      : DEFAULT_FORMAT_SETTINGS.weekStartsOn,
    currency: /^[A-Z]{3}$/.test(row.currency) ? row.currency : DEFAULT_FORMAT_SETTINGS.currency,
    timeZone: isValidTimeZone(row.timezone) ? row.timezone : DEFAULT_FORMAT_SETTINGS.timeZone,
  };
}

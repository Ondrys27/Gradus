import { format as formatDateFns } from "date-fns";
import { currencyDigits, currencyDisplayName, CURRENCY_CODES } from "./currency";

/**
 * All user-visible formatting goes through this module.
 * Formats are language-independent: they come from `user_settings`, not from the UI locale.
 * Signed-in screens read them with `useFormatSettings()`; without a user the defaults apply.
 */

/** Number styles offered in settings, stored in `user_settings.number_format`. */
export const NUMBER_FORMATS = {
  cs: "cs-CZ", // 1 234 567,89
  en: "en-US", // 1,234,567.89
  de: "de-DE", // 1.234.567,89
  fr: "fr-FR", // 1 234 567,89 (narrow spaces)
  ch: "de-CH", // 1’234’567.89
} as const;
export type NumberFormatKey = keyof typeof NUMBER_FORMATS;

/** date-fns patterns offered in settings, stored in `user_settings.date_format`. */
export const DATE_FORMATS = [
  "d. M. yyyy",
  "dd.MM.yyyy",
  "dd/MM/yyyy",
  "MM/dd/yyyy",
  "yyyy-MM-dd",
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/** date-fns patterns offered in settings, stored in `user_settings.time_format`. */
export const TIME_FORMATS = ["HH:mm", "h:mm a"] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];

/** Monday, Sunday, Saturday — stored in `user_settings.first_day_of_week` (0 = Sunday). */
export const WEEK_STARTS = [1, 0, 6] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];

/**
 * Every currency in circulation (ISO 4217, generated into
 * src/config/currencies.ts). Display only: amounts are never converted.
 */
export const CURRENCIES: readonly string[] = CURRENCY_CODES;

export type FormatSettings = {
  /** BCP 47 locale used only for number grouping and decimal separators. */
  numberLocale: string;
  /** date-fns pattern for calendar dates. */
  dateFormat: string;
  /** date-fns pattern for clock times. */
  timeFormat: string;
  weekStartsOn: WeekStart;
  /** ISO 4217 code for money. Changes only how amounts are shown, never converts them. */
  currency: string;
  /** IANA zone; day boundaries are always computed in the user's zone, never UTC. */
  timeZone: string;
};

export const DEFAULT_FORMAT_SETTINGS: FormatSettings = {
  numberLocale: "cs-CZ",
  dateFormat: "d. M. yyyy",
  timeFormat: "HH:mm",
  weekStartsOn: 1,
  currency: "CZK",
  timeZone: "Europe/Prague",
};

export type NumberFormat = {
  style?: "decimal" | "percent" | "currency";
  /** ISO 4217 code for `style: "currency"`; defaults to the user's currency. */
  currency?: string;
  decimals?: number;
  /** Always show the sign (except for zero), e.g. a change against last period. */
  signed?: boolean;
  /** "code" shows the ISO code ("12,40 USD") instead of the symbol ("12,40 US$"). */
  currencyDisplay?: "symbol" | "code";
  /** Thousands separators; off for machine-readable files such as CSV. */
  grouping?: boolean;
};

export function formatNumber(
  value: number,
  options: NumberFormat = {},
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  const {
    style = "decimal",
    currency,
    decimals = 0,
    signed = false,
    currencyDisplay = "symbol",
    grouping = true,
  } = options;
  const code = style === "currency" ? (currency ?? settings.currency) : undefined;
  // A currency is never written with more decimals than it has: JPY, HUF and KRW none.
  const places = code ? Math.min(decimals, currencyDigits(code)) : decimals;
  return new Intl.NumberFormat(settings.numberLocale, {
    style,
    signDisplay: signed ? "exceptZero" : "auto",
    currency: code,
    currencyDisplay: style === "currency" ? currencyDisplay : undefined,
    useGrouping: grouping,
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  }).format(value);
}

/** A file's size: "840 kB", "2,4 MB" (binary units, one decimal from a megabyte). */
export function formatFileSize(bytes: number, settings: FormatSettings = DEFAULT_FORMAT_SETTINGS): string {
  const MB = 1024 * 1024;
  if (bytes >= MB) return `${formatNumber(bytes / MB, { decimals: 1 }, settings)} MB`;
  return `${formatNumber(Math.max(1, Math.round(bytes / 1024)), {}, settings)} kB`;
}

/** Money in the user's number format. Never converts: `currency` only picks the symbol. */
export function formatCurrency(
  value: number,
  currency?: string,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
  decimals = 0,
): string {
  return formatNumber(value, { style: "currency", currency, decimals }, settings);
}

/**
 * A price: whole amounts without decimals ("490 Kč", "19 €"), others with all
 * the decimals of the currency ("0,99 €", "1,19 US$"; JPY always whole).
 */
export function formatPrice(
  value: number,
  currency: string,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  const decimals = Number.isInteger(value) ? 0 : currencyDigits(currency);
  return formatCurrency(value, currency, settings, decimals);
}

/**
 * An amount in US dollars, always with two decimals and the ISO code:
 * "0,00 USD", "12,40 USD" (AI costs and caps in the administration).
 */
export function formatUsd(value: number, settings: FormatSettings = DEFAULT_FORMAT_SETTINGS): string {
  return formatNumber(
    value,
    { style: "currency", currency: "USD", decimals: 2, currencyDisplay: "code" },
    settings,
  );
}

/**
 * A number for a CSV file: dot as the decimal separator, no grouping and a
 * fixed number of decimals ("1234.50"), whatever the user's number format.
 */
export function formatCsvDecimal(value: number, decimals: number): string {
  return formatNumber(value, { decimals, grouping: false }, { ...DEFAULT_FORMAT_SETTINGS, numberLocale: "en-US" });
}

/** Calendar date (no time, no time zone) as `yyyy-MM-dd`. */
export type IsoDate = string;

export function isoDateToLocal(value: IsoDate): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function localToIsoDate(date: Date): IsoDate {
  return formatDateFns(date, "yyyy-MM-dd");
}

/** Today's calendar date in the user's time zone. */
export function todayIsoDate(
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
  now: Date = new Date(),
): IsoDate {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: settings.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatCalendarDate(
  value: IsoDate,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  return formatDateFns(isoDateToLocal(value), settings.dateFormat);
}

/**
 * Day and month without the year, for chart axes, e.g. "8. 10." — in the
 * number style of the settings, not the UI language.
 */
export function formatDayMonth(
  value: IsoDate,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  return new Intl.DateTimeFormat(settings.numberLocale, {
    day: "numeric",
    month: "numeric",
  }).format(isoDateToLocal(value));
}

/** Day number inside a calendar grid. */
export function formatDayOfMonth(
  date: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  return formatNumber(date.getDate(), {}, settings);
}

/** Month and year heading in the UI language, e.g. "September 2026" / "září 2026". */
export function formatMonthYear(date: Date, uiLocale: string): string {
  return new Intl.DateTimeFormat(uiLocale, { month: "long", year: "numeric" }).format(date);
}

/** Short month name in the UI language, e.g. "Sep" / "zář". */
export function formatMonthShort(date: Date, uiLocale: string): string {
  return new Intl.DateTimeFormat(uiLocale, { month: "short" }).format(date);
}

/** Two-letter weekday label in the UI language. */
export function formatWeekdayShort(date: Date, uiLocale: string): string {
  return new Intl.DateTimeFormat(uiLocale, { weekday: "short" }).format(date);
}

/** One formatter per zone: building them is the slow part, and lists show hundreds. */
const wallClockFormatters = new Map<string, Intl.DateTimeFormat>();
function wallClockFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = wallClockFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    wallClockFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * Wall-clock reading of an instant in the user's zone, as a local `Date` that
 * date-fns can format. Only for display; never send it back to the database.
 */
export function toZonedWallClock(instant: Date, timeZone: string): Date {
  const parts = wallClockFormatter(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return new Date(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
}

/** Clock time without a date or zone, `HH:mm` (24 h). */
export type IsoTime = string;

/**
 * The instant at which the wall clock in `timeZone` shows `date` `time`.
 * The inverse of `toZonedWallClock`; this is what gets stored (UTC).
 * A time skipped by a DST jump resolves to the moment just after it.
 */
export function zonedWallClockToInstant(date: IsoDate, time: IsoTime, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wanted = Date.UTC(y, m - 1, d, hh, mm);
  let guess = wanted;
  // Two passes settle the offset, including right next to a DST change.
  for (let pass = 0; pass < 2; pass++) {
    const shown = toZonedWallClock(new Date(guess), timeZone);
    const shownUtc = Date.UTC(
      shown.getFullYear(),
      shown.getMonth(),
      shown.getDate(),
      shown.getHours(),
      shown.getMinutes(),
    );
    guess += wanted - shownUtc;
  }
  return new Date(guess);
}

/** Date and `HH:mm` of an instant in the user's zone, for editing it. */
export function instantToZonedParts(
  instant: Date,
  timeZone: string,
): { date: IsoDate; time: IsoTime } {
  const wall = toZonedWallClock(instant, timeZone);
  return { date: formatDateFns(wall, "yyyy-MM-dd"), time: formatDateFns(wall, "HH:mm") };
}

/** A clock time like "14:30" in the user's time format, e.g. "2:30 PM". */
export function formatIsoTime(
  time: IsoTime,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  const [hh, mm] = time.split(":").map(Number);
  return formatDateFns(new Date(2000, 0, 1, hh, mm), settings.timeFormat);
}

/** A duration as a stopwatch, `HH:MM:SS`; the same in every language. */
export function formatStopwatch(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
}

/** Whole hours and the minutes left over, for totals written with translated units. */
export function splitDuration(totalSeconds: number): { hours: number; minutes: number } {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

/** Date of an instant (timestamptz) in the user's zone. */
export function formatDate(
  instant: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  return formatDateFns(toZonedWallClock(instant, settings.timeZone), settings.dateFormat);
}

/** Clock time of an instant in the user's zone. */
export function formatTime(
  instant: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  return formatDateFns(toZonedWallClock(instant, settings.timeZone), settings.timeFormat);
}

export function formatDateTime(
  instant: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): string {
  return `${formatDate(instant, settings)} ${formatTime(instant, settings)}`;
}

/**
 * A moment as a booking names it, in the settings zone: the short weekday in
 * the UI language, day and month in the number style and the clock time,
 * e.g. "út 12. 11. 14:00" / "Tue 12/11 14:00".
 */
export function formatSlotMoment(
  instant: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
  uiLocale: string = "cs",
): string {
  const wall = toZonedWallClock(instant, settings.timeZone);
  const weekday = new Intl.DateTimeFormat(uiLocale, { weekday: "short" }).format(wall);
  const dayMonth = new Intl.DateTimeFormat(settings.numberLocale, {
    day: "numeric",
    month: "numeric",
  }).format(wall);
  return `${weekday} ${dayMonth} ${formatTime(instant, settings)}`;
}

/**
 * A date as one says it, in the settings zone and the UI language: the long
 * weekday, day and month, no year and no time, e.g. "úterý 10. listopadu" /
 * "Tuesday, 10 November". The booking confirmation's big line.
 */
export function formatSpokenDate(
  instant: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
  uiLocale: string = "cs",
): string {
  const wall = toZonedWallClock(instant, settings.timeZone);
  return new Intl.DateTimeFormat(uiLocale, { weekday: "long", day: "numeric", month: "long" }).format(wall);
}

/** The whole date of a moment for an e-mail: weekday, date and time, e.g. "úterý 12. 11. 2026 14:00". */
export function formatLongMoment(
  instant: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
  uiLocale: string = "cs",
): string {
  const wall = toZonedWallClock(instant, settings.timeZone);
  const weekday = new Intl.DateTimeFormat(uiLocale, { weekday: "long" }).format(wall);
  return `${weekday} ${formatDate(instant, settings)} ${formatTime(instant, settings)}`;
}

/**
 * When something was last changed, as a list shows it: the time for today
 * (in the user's zone), the date otherwise.
 */
export function formatEditedAt(
  instant: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
  now: Date = new Date(),
): string {
  return todayIsoDate(settings, instant) === todayIsoDate(settings, now)
    ? formatTime(instant, settings)
    : formatDate(instant, settings);
}

/**
 * When an entry of a history happened, as the timeline says it (33.1): "today"
 * or "yesterday" with the clock time, else the date and time. Days in the
 * user's zone; the words come from the translations, the rest is formatted
 * here. `exact` is the full date and time for the hover title.
 */
export type DayMoment = {
  day: "today" | "yesterday" | null;
  time: string;
  date: string;
  exact: string;
};

export function dayMoment(
  instant: Date,
  now: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): DayMoment {
  const day = todayIsoDate(settings, instant);
  const today = todayIsoDate(settings, now);
  const days = Math.round(
    (isoDateToLocal(today).getTime() - isoDateToLocal(day).getTime()) / 86_400_000,
  );
  return {
    day: days === 0 ? "today" : days === 1 ? "yesterday" : null,
    time: formatTime(instant, settings),
    date: formatDate(instant, settings),
    exact: formatDateTime(instant, settings),
  };
}

/**
 * When someone was last in the app, the way people say it (30.5): a moment
 * ago (under 5 minutes), minutes under an hour, hours the same day (or under
 * 6 hours, past midnight), yesterday, the weekday within a week, then only
 * the date. Days in the viewer's zone. The words come from the translations
 * (`presence.lastSeen.*`); the date is formatted here.
 */
export type LastSeenWhen =
  | { kind: "moment" }
  | { kind: "minutes"; count: number }
  | { kind: "hours"; count: number }
  | { kind: "yesterday" }
  | { kind: "weekday"; day: number }
  | { kind: "date"; date: string };

export function lastSeenWhen(
  instant: Date,
  now: Date,
  settings: FormatSettings = DEFAULT_FORMAT_SETTINGS,
): LastSeenWhen {
  const ms = Math.max(0, now.getTime() - instant.getTime());
  if (ms < 5 * 60_000) return { kind: "moment" };
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return { kind: "minutes", count: minutes };
  const seenDay = todayIsoDate(settings, instant);
  const days = Math.round(
    (isoDateToLocal(todayIsoDate(settings, now)).getTime() - isoDateToLocal(seenDay).getTime()) /
      86_400_000,
  );
  const hours = Math.floor(ms / 3_600_000);
  if (days <= 0 || hours < 6) return { kind: "hours", count: hours };
  if (days === 1) return { kind: "yesterday" };
  if (days < 7) return { kind: "weekday", day: isoDateToLocal(seenDay).getDay() };
  return { kind: "date", date: formatDate(instant, settings) };
}

/**
 * How far an instant is from now in the UI language, next to the exact date:
 * "in 3 hours", "2 days ago" / "za 3 hodiny", "před 2 dny". Minutes under an
 * hour, hours under a day, then days; months only past six weeks.
 */
export function formatRelativeTime(instant: Date, now: Date, uiLocale: string): string {
  const diff = instant.getTime() - now.getTime();
  const minutes = Math.round(diff / 60_000);
  const format = new Intl.RelativeTimeFormat(uiLocale, { numeric: "always" });
  if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
  const hours = Math.round(diff / 3_600_000);
  if (Math.abs(hours) < 24) return format.format(hours, "hour");
  const days = Math.round(diff / 86_400_000);
  if (Math.abs(days) < 45) return format.format(days, "day");
  return format.format(Math.round(days / 30), "month");
}

/** Full weekday name in the UI language, e.g. "Monday" / "pondělí". */
export function formatWeekdayLong(date: Date, uiLocale: string): string {
  return new Intl.DateTimeFormat(uiLocale, { weekday: "long" }).format(date);
}

/** Short weekday name for a day number (0 = Sunday) in the UI language, e.g. "Mon" / "po". */
export function weekdayShortName(day: number, uiLocale: string): string {
  return formatWeekdayShort(new Date(2023, 0, 1 + day), uiLocale);
}

/** Weekday name for a day number (0 = Sunday) in the UI language. */
export function weekdayName(day: number, uiLocale: string): string {
  // 2023-01-01 was a Sunday.
  return formatWeekdayLong(new Date(2023, 0, 1 + day), uiLocale);
}

/** Country name in the UI language, e.g. "Czechia" / "Česko". */
export function countryName(code: string, uiLocale: string): string {
  try {
    return new Intl.DisplayNames([uiLocale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Currency name in the UI language, e.g. "Czech Koruna" / "česká koruna". */
export function currencyName(code: string, uiLocale: string): string {
  return currencyDisplayName(code, uiLocale);
}

/** Minutes a time zone is ahead of UTC at a given moment (negative when behind). */
export function utcOffsetMinutes(timeZone: string, at: Date = new Date()): number {
  const wall = toZonedWallClock(at, timeZone);
  const wallAsUtc = Date.UTC(
    wall.getFullYear(),
    wall.getMonth(),
    wall.getDate(),
    wall.getHours(),
    wall.getMinutes(),
  );
  const instant = Math.floor(at.getTime() / 60_000) * 60_000;
  return Math.round((wallAsUtc - instant) / 60_000);
}

/** Offset from UTC, the same in every language: "UTC", "UTC+2", "UTC-3:30", "UTC+5:45". */
export function formatUtcOffset(timeZone: string, at: Date = new Date()): string {
  const minutes = utcOffsetMinutes(timeZone, at);
  if (minutes === 0) return "UTC";
  const sign = minutes > 0 ? "+" : "-";
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

/** A list in the UI language, e.g. "a, b and c" / "a, b a c". */
export function formatList(items: string[], uiLocale: string): string {
  return new Intl.ListFormat(uiLocale, { style: "long", type: "conjunction" }).format(items);
}

/** A choice in the UI language, e.g. "a, b or c" / "a, b nebo c". */
export function formatOrList(items: string[], uiLocale: string): string {
  return new Intl.ListFormat(uiLocale, { style: "long", type: "disjunction" }).format(items);
}

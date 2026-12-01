/**
 * The offer "Add Gradus to your home screen" (32.5): once, on a phone, after
 * the third day of use, never during the tutorial or a guide and never in the
 * installed app. "Not now" asks again in 30 days, "Don't offer again" never;
 * an offer left without an answer counts as "Not now" from the next day.
 * The state lives on the device (localStorage): installing is about this
 * phone, not the account. Days are counted in the user's time zone.
 */

export const OFFER_STORAGE_KEY = "gradus.pwa.offer";
/** Days of use before the offer: it comes on the fourth day the app is opened. */
export const OFFER_AFTER_DAYS = 3;
export const OFFER_SNOOZE_DAYS = 30;
/** Only so many days are remembered; enough to know the threshold was passed. */
const DAYS_KEPT = 10;

export type OfferState = {
  /** Days (YYYY-MM-DD in the user's zone) the app was opened on this device, oldest first. */
  days: string[];
  /** The day the bar was last on screen. */
  offeredOn: string | null;
  /** "Not now": not before this day. */
  snoozedUntil: string | null;
  /** "Don't offer again". */
  never: boolean;
  /** Installed from here or found running as the installed app. */
  installed: boolean;
};

export const EMPTY_OFFER: OfferState = {
  days: [],
  offeredOn: null,
  snoozedUntil: null,
  never: false,
  installed: false,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whatever localStorage holds, as a state; anything broken is a fresh start. */
export function parseOfferState(raw: string | null): OfferState {
  if (!raw) return EMPTY_OFFER;
  try {
    const value = JSON.parse(raw) as Partial<OfferState> | null;
    if (!value || typeof value !== "object") return EMPTY_OFFER;
    const day = (input: unknown) => (typeof input === "string" && DAY.test(input) ? input : null);
    return {
      days: Array.isArray(value.days) ? value.days.filter((item): item is string => day(item) !== null) : [],
      offeredOn: day(value.offeredOn),
      snoozedUntil: day(value.snoozedUntil),
      never: value.never === true,
      installed: value.installed === true,
    };
  } catch {
    return EMPTY_OFFER;
  }
}

/** The day of an instant in a time zone, YYYY-MM-DD (a key, never shown). */
export function dayKeyIn(at: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(at);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/** A day key moved by whole days (calendar arithmetic on the date, no zone involved). */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Today counted as a day of use. */
export function recordDay(state: OfferState, today: string): OfferState {
  if (state.days.includes(today)) return state;
  return { ...state, days: [...state.days, today].sort().slice(-DAYS_KEPT) };
}

export type OfferMoment = {
  today: string;
  phone: boolean;
  /** Running as the installed app (display-mode standalone, iOS navigator.standalone). */
  standalone: boolean;
  /** The tutorial or a guide is on screen. */
  tutorial: boolean;
};

export type OfferBlock = "installed" | "notPhone" | "never" | "tutorial" | "snoozed" | "tooEarly";

/** Why the bar stays away, or null when it may show now. */
export function offerBlock(state: OfferState, moment: OfferMoment): OfferBlock | null {
  if (moment.standalone || state.installed) return "installed";
  if (!moment.phone) return "notPhone";
  if (state.never) return "never";
  if (moment.tutorial) return "tutorial";
  if (state.snoozedUntil && moment.today < state.snoozedUntil) return "snoozed";
  // Offered on an earlier day and not answered: as if "Not now" was pressed that day.
  if (state.offeredOn && state.offeredOn !== moment.today && moment.today < addDays(state.offeredOn, OFFER_SNOOZE_DAYS)) {
    return "snoozed";
  }
  const before = state.days.filter((day) => day < moment.today).length;
  if (before < OFFER_AFTER_DAYS) return "tooEarly";
  return null;
}

/** The bar came on screen today; true the first time it does that day (when it is measured). */
export function markOffered(state: OfferState, today: string): { state: OfferState; first: boolean } {
  if (state.offeredOn === today) return { state, first: false };
  return { state: { ...state, offeredOn: today }, first: true };
}

export function snoozeOffer(state: OfferState, today: string): OfferState {
  return { ...state, snoozedUntil: addDays(today, OFFER_SNOOZE_DAYS) };
}

export function neverOffer(state: OfferState): OfferState {
  return { ...state, never: true };
}

export function markInstalled(state: OfferState): OfferState {
  return state.installed ? state : { ...state, installed: true };
}

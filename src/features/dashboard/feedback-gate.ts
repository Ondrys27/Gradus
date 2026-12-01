import { z } from "zod";

/**
 * When the app may ask someone for their opinion (32.3): the satisfaction
 * survey on the dashboard and the survey after a meeting alike. Only an
 * account that has settled in: at least 30 days old, with the app open on at
 * least 10 of the last 30 days, that made at least 5 records of its own
 * (deals, tasks, contacts, notes), at least 60 days after its last answer or
 * close of any such request; never during the tutorial or a guide, never in
 * the first 2 minutes after the app was opened. The thresholds are set in
 * Administration → AI and Grady → Rules (app_settings.feedback_rules, the
 * same checks as valid_feedback_rules()); the facts come from
 * feedback_status() for the signed-in account.
 */

const whole = (min: number, max: number) => z.number().int().min(min).max(max);

export const feedbackRulesSchema = z
  .object({
    min_account_days: whole(0, 365),
    min_active_days: whole(0, 30),
    min_records: whole(0, 100),
    interval_days: whole(1, 365),
    settle_seconds: whole(0, 3600),
  })
  .strict();
export type FeedbackRules = z.infer<typeof feedbackRulesSchema>;

export const DEFAULT_FEEDBACK_RULES: FeedbackRules = {
  min_account_days: 30,
  min_active_days: 10,
  min_records: 5,
  interval_days: 60,
  settle_seconds: 120,
};

/** The window the active days are counted in. */
export const ACTIVE_WINDOW_DAYS = 30;

export type FeedbackStatus = {
  createdAt: string | null;
  /** Days of the last 30 (in the account's zone) with the app open. */
  activeDays: number;
  /** Own records, counted up to the threshold. */
  records: number;
  lastSatisfactionAt: string | null;
  /** The last answer or close of any request for an opinion. */
  feedbackLastAt: string | null;
  /** A close of the satisfaction survey before 32.3 hid it until then. */
  snoozedUntil: string | null;
  rules: FeedbackRules;
};

const instant = z.string().nullable().optional().transform((value) => value ?? null);

const statusSchema = z.object({
  created_at: instant,
  active_days: z.number().int().min(0).catch(0),
  records: z.number().int().min(0).catch(0),
  last_satisfaction_at: instant,
  feedback_last_at: instant,
  snoozed_until: instant,
  rules: feedbackRulesSchema.catch(DEFAULT_FEEDBACK_RULES),
});

/** feedback_status() as the app reads it; null when there is nothing usable (nobody is asked). */
export function parseFeedbackStatus(raw: unknown): FeedbackStatus | null {
  const parsed = statusSchema.safeParse(raw);
  if (!parsed.success) return null;
  const value = parsed.data;
  return {
    createdAt: value.created_at,
    activeDays: value.active_days,
    records: value.records,
    lastSatisfactionAt: value.last_satisfaction_at,
    feedbackLastAt: value.feedback_last_at,
    snoozedUntil: value.snoozed_until,
    rules: value.rules,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Why someone is not asked now; null = they may be. */
export type FeedbackBlock = "new" | "inactive" | "fewRecords" | "recent" | "snoozed" | "tutorial" | "settling";

export type FeedbackMoment = {
  now: Date;
  /** When this tab opened the app (performance.timeOrigin). */
  openedAt: number;
  /** The tutorial or a guide runs. */
  tutorial: boolean;
};

const since = (iso: string | null, now: Date) => {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  return Number.isFinite(at) ? now.getTime() - at : null;
};

export function feedbackBlock(status: FeedbackStatus, moment: FeedbackMoment): FeedbackBlock | null {
  const { rules } = status;
  const age = since(status.createdAt, moment.now);
  if (age === null || age < rules.min_account_days * DAY_MS) return "new";
  if (status.activeDays < rules.min_active_days) return "inactive";
  if (status.records < rules.min_records) return "fewRecords";
  const last = since(status.feedbackLastAt, moment.now);
  if (last !== null && last < rules.interval_days * DAY_MS) return "recent";
  const snoozed = status.snoozedUntil ? new Date(status.snoozedUntil).getTime() : Number.NaN;
  if (Number.isFinite(snoozed) && moment.now.getTime() < snoozed) return "snoozed";
  if (moment.tutorial) return "tutorial";
  if (moment.now.getTime() - moment.openedAt < rules.settle_seconds * 1000) return "settling";
  return null;
}

/** Any request for an opinion (the survey after a meeting) may be shown now. */
export function feedbackAllowed(status: FeedbackStatus | null, moment: FeedbackMoment): boolean {
  return status !== null && feedbackBlock(status, moment) === null;
}

/** The satisfaction survey: allowed, and its own last answer at least the interval back. */
export function satisfactionDue(status: FeedbackStatus | null, moment: FeedbackMoment): boolean {
  if (!feedbackAllowed(status, moment)) return false;
  const last = since(status!.lastSatisfactionAt, moment.now);
  return last === null || last >= status!.rules.interval_days * DAY_MS;
}

/** How long until the first minutes after opening the app have passed (0 = already). */
export function settleDelay(status: FeedbackStatus | null, openedAt: number, now: number): number {
  if (!status) return 0;
  return Math.max(0, openedAt + status.rules.settle_seconds * 1000 - now);
}

/**
 * When this tab opened the app; the moment of loading the page, also across
 * moves inside the app. End-to-end tests outside production skip the first
 * minutes through localStorage, so they need not wait.
 */
export function appOpenedAt(): number {
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
    try {
      if (window.localStorage.getItem("gradus.e2e.feedbackSettled") === "1") return 0;
    } catch {
      // Storage refused: the real moment.
    }
  }
  if (typeof performance !== "undefined" && Number.isFinite(performance.timeOrigin)) {
    return Math.round(performance.timeOrigin);
  }
  return Date.now();
}

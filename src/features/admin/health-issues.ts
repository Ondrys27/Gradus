import type { EnvRow } from "./env-health";

/**
 * What is wrong with the system, said so a person can act on it (36.8): which
 * variable or job exactly, what does not work because of it, who is to fix it
 * and how. One list for the daily summary and for System health, so both say
 * the same thing. Pure; the loading is in server/health-issues.ts.
 */

export const HEALTH_AREAS = ["env", "cron", "email", "stripe", "rates"] as const;
export type HealthArea = (typeof HEALTH_AREAS)[number];

export type HealthIssue = {
  /** Stable across days: "env:INTEGRATIONS_ENCRYPTION_KEY", "cron:exchange-rates". */
  id: string;
  area: HealthArea;
  status: "warn" | "bad";
  /** The variable or job; for e-mail, Stripe and rates the thing itself. */
  name: string;
  /** Key of `admin.health.env.purposes` (env only). */
  purpose?: string;
  state?: "missing" | "invalid";
};

/** An issue with when it began; null = not remembered yet. */
export type TrackedIssue = HealthIssue & { since: string | null };

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export type IssueText = {
  title: string;
  impact: string;
  who: string;
  how: string;
  /** Where to do it: Vercel for variables, a page of the administration otherwise. */
  href: string;
  hrefLabel: string;
};

export const VERCEL_URL = "https://vercel.com/dashboard";

/** Only the required variables are problems; an optional one off is a choice (shown in System health). */
export function envIssues(rows: EnvRow[]): HealthIssue[] {
  return rows
    .filter((row) => row.required && row.state !== "ok")
    .map((row) => ({
      id: `env:${row.name}`,
      area: "env" as const,
      status: "bad" as const,
      name: row.name,
      purpose: row.purpose,
      state: row.state === "invalid" ? ("invalid" as const) : ("missing" as const),
    }));
}

const K = "admin.healthIssues";

/** The texts of one issue; `adminUrl` is the administration's address (absolute in an e-mail). */
export function describeIssue(issue: HealthIssue, t: Translate, adminUrl: string): IssueText {
  const values = { name: issue.name };
  if (issue.area === "env") {
    return {
      title: t(`${K}.title.env.${issue.state ?? "missing"}`, values),
      impact: t(`${K}.impact.env.${issue.purpose ?? "other"}`, values),
      who: t(`${K}.who.owner`),
      how: t(`${K}.how.env`, values),
      href: VERCEL_URL,
      hrefLabel: t(`${K}.open.vercel`),
    };
  }
  const page = {
    cron: "/zdravi",
    email: "/chyby?tab=alerts",
    stripe: "/naklady",
    rates: "/zdravi",
  }[issue.area];
  return {
    title: t(`${K}.title.${issue.area}`, values),
    impact: t(`${K}.impact.${issue.area}`, values),
    who: t(`${K}.who.admin`),
    how: t(`${K}.how.${issue.area}`, values),
    href: `${adminUrl}${page}`,
    hrefLabel: t(`${K}.open.admin`),
  };
}

const DAY_MS = 86_400_000;
/** A problem is reported every day for this long, then once a week. */
export const DAILY_REPORT_DAYS = 7;
export const WEEKLY_REPORT_MS = 7 * DAY_MS - 6 * 3_600_000;

export type StoredIssue = {
  id: string;
  first_seen_at: string;
  last_reported_at: string | null;
  snoozed_until: string | null;
};

export type IssuePlan = {
  /** To say in the summary now, with when each began. */
  report: TrackedIssue[];
  /** Still there and already reported this week: only counted. */
  quiet: TrackedIssue[];
  /** Snoozed by somebody: not mentioned. */
  snoozed: TrackedIssue[];
  /** Not in the stored list yet. */
  fresh: string[];
  /** Stored but gone: fixed. */
  resolved: string[];
};

/**
 * Which of the problems to say today. A new one at once; one that lasts is
 * said every day with "since …" for its first week, then once a week; a
 * snoozed one not at all; one that went away leaves the list.
 */
export function planIssueReports(current: HealthIssue[], stored: StoredIssue[], nowMs: number): IssuePlan {
  const byId = new Map(stored.map((row) => [row.id, row]));
  const plan: IssuePlan = { report: [], quiet: [], snoozed: [], fresh: [], resolved: [] };
  for (const issue of current) {
    const row = byId.get(issue.id);
    const tracked: TrackedIssue = { ...issue, since: row?.first_seen_at ?? null };
    if (!row) {
      plan.fresh.push(issue.id);
      plan.report.push(tracked);
      continue;
    }
    if (row.snoozed_until && Date.parse(row.snoozed_until) > nowMs) {
      plan.snoozed.push(tracked);
      continue;
    }
    const age = nowMs - Date.parse(row.first_seen_at);
    const lastReported = row.last_reported_at ? Date.parse(row.last_reported_at) : null;
    const due = lastReported === null || age < DAILY_REPORT_DAYS * DAY_MS || nowMs - lastReported >= WEEKLY_REPORT_MS;
    (due ? plan.report : plan.quiet).push(tracked);
  }
  const currentIds = new Set(current.map((issue) => issue.id));
  plan.resolved = stored.filter((row) => !currentIds.has(row.id)).map((row) => row.id);
  return plan;
}

export const SNOOZE_DAYS = [7, 30] as const;

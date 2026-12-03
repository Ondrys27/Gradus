import type { TrackedChannel } from "@/features/marketing/attribution/links";
import { isTrackedChannel } from "@/features/marketing/attribution/links";

/**
 * The numbers of Administration → Marketing (34.3) without I/O: how the
 * rows of marketing_stats / marketing_link_stats read, the groupings, the
 * steps of the funnel. Shared by the pages, the overview's widgets, the
 * daily digest and the connector's tools for the operator.
 */

/** How the table of Sources groups (the connector adds "link"). */
export const MARKETING_GROUPS = ["source", "campaign", "content", "day"] as const;
export type MarketingGroup = (typeof MARKETING_GROUPS)[number];

export function isMarketingGroup(value: unknown): value is MarketingGroup {
  return typeof value === "string" && (MARKETING_GROUPS as readonly string[]).includes(value);
}

/** Channels named in words (`admin.marketing.sources.<key>`); any other shows as it is (a domain). */
export const SOURCE_LABEL_KEYS = [
  "direct",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "linkedin",
  "x",
  "threads",
  "google",
  "seznam",
  "bing",
  "duckduckgo",
  "chatgpt",
  "perplexity",
  "claude",
  "email",
  "partner",
  "qr",
  "podcast",
  "whatsapp",
  "telegram",
  "reddit",
  "pinterest",
  "ads",
  "other",
] as const;

export const MARKETING_TABS = ["sources", "links", "waitlist"] as const;
export type MarketingTab = (typeof MARKETING_TABS)[number];

export function parseMarketingTab(value: unknown): MarketingTab {
  return typeof value === "string" && (MARKETING_TABS as readonly string[]).includes(value)
    ? (value as MarketingTab)
    : "sources";
}

export type MarketingRow = {
  /** The channel, campaign, content, day (YYYY-MM-DD) or link code; null = none given. */
  key: string | null;
  clicks: number;
  waitlist: number;
  confirmed: number;
  /** Of the waitlist entries, how many have an account by now. */
  withAccount: number;
  accounts: number;
  paying: number;
};

export type TrackedLinkRow = {
  id: string;
  code: string;
  channel: TrackedChannel;
  campaign: string;
  content: string | null;
  targetPath: string;
  createdAt: string;
  clicks: number;
  waitlist: number;
  accounts: number;
  paying: number;
};

export type WaitlistOverview = {
  total: number;
  confirmed: number;
  withAccount: number;
  invited: number;
  invitable: number;
};

const count = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const textOrNull = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);

export function parseMarketingRows(data: unknown): MarketingRow[] {
  if (!Array.isArray(data)) return [];
  return data.map((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      key: textOrNull(row.key),
      clicks: count(row.clicks),
      waitlist: count(row.waitlist),
      confirmed: count(row.confirmed),
      withAccount: count(row.with_account),
      accounts: count(row.accounts),
      paying: count(row.paying),
    };
  });
}

export function parseTrackedLinks(data: unknown): TrackedLinkRow[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.code !== "string" || !isTrackedChannel(row.channel)) {
      return [];
    }
    return [
      {
        id: row.id,
        code: row.code,
        channel: row.channel,
        campaign: String(row.campaign ?? ""),
        content: textOrNull(row.content),
        targetPath: String(row.target_path ?? "/"),
        createdAt: String(row.created_at ?? ""),
        clicks: count(row.clicks),
        waitlist: count(row.waitlist),
        accounts: count(row.accounts),
        paying: count(row.paying),
      },
    ];
  });
}

export function parseWaitlistOverview(data: unknown): WaitlistOverview {
  const row = ((Array.isArray(data) ? data[0] : data) ?? {}) as Record<string, unknown>;
  return {
    total: count(row.total),
    confirmed: count(row.confirmed),
    withAccount: count(row.with_account),
    invited: count(row.invited),
    invitable: count(row.invitable),
  };
}

/** The totals of a list of rows (the funnel of a period). */
export function totalOf(rows: readonly MarketingRow[]): MarketingRow {
  return rows.reduce<MarketingRow>(
    (total, row) => ({
      key: null,
      clicks: total.clicks + row.clicks,
      waitlist: total.waitlist + row.waitlist,
      confirmed: total.confirmed + row.confirmed,
      withAccount: total.withAccount + row.withAccount,
      accounts: total.accounts + row.accounts,
      paying: total.paying + row.paying,
    }),
    { key: null, clicks: 0, waitlist: 0, confirmed: 0, withAccount: 0, accounts: 0, paying: 0 },
  );
}

export const FUNNEL_STEPS = ["clicks", "waitlist", "accounts", "paying"] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

/**
 * The funnel clicks → waitlist → accounts → paying, each step with its share
 * of the step before (null when the step before is empty). Accounts that did
 * not come through the waitlist count too: the steps are counts of the
 * period, not one person followed through.
 */
export function funnelOf(total: MarketingRow): { step: FunnelStep; value: number; rate: number | null }[] {
  return FUNNEL_STEPS.map((step, index) => {
    const value = total[step];
    const before = index > 0 ? total[FUNNEL_STEPS[index - 1]!] : null;
    return { step, value, rate: before === null ? null : before > 0 ? value / before : null };
  });
}

/** The few sources worth a line (a widget, the digest): most accounts and entries first. */
export function topSources(rows: readonly MarketingRow[], limit = 3): MarketingRow[] {
  return rows
    .filter((row) => row.waitlist + row.accounts > 0)
    .sort((a, b) => b.accounts + b.waitlist - (a.accounts + a.waitlist) || b.accounts - a.accounts)
    .slice(0, limit);
}

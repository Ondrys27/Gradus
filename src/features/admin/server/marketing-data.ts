import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { daysBetween, METRICS_TIMEZONE } from "@/lib/analytics/metrics";
import type { IsoDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";
import {
  parseMarketingRows,
  parseTrackedLinks,
  parseWaitlistOverview,
  type MarketingRow,
  type TrackedLinkRow,
  type WaitlistOverview,
} from "../marketing";
import type { ChartData } from "../types";
import type { AdminQuery } from "./metrics-data";

/**
 * The numbers of Administration → Marketing (34.3): counts from the
 * database functions of the step, never an e-mail. Server code after the
 * admin guard, or the connector after it checked the operator's role.
 */

type Admin = SupabaseClient<Database>;

/** A period of whole days in the zone of the metrics, with or without the internal accounts. */
export type MarketingRange = { from: IsoDate; to: IsoDate; includeInternal: boolean };

export function rangeOf(q: AdminQuery): MarketingRange {
  return { from: q.range.from, to: q.range.to, includeInternal: q.view.internal };
}

export async function loadMarketingStats(
  range: MarketingRange,
  group: "day" | "source" | "campaign" | "content" | "link" | "all",
  admin: Admin = createAdminClient(),
): Promise<MarketingRow[]> {
  const { data, error } = await admin.rpc("marketing_stats", {
    _from: range.from,
    _to: range.to,
    _group: group,
    _include_internal: range.includeInternal,
    _tz: METRICS_TIMEZONE,
  });
  if (error) throw new Error(`marketing_stats: ${error.message}`);
  return parseMarketingRows(data);
}

export async function loadTrackedLinks(
  range: MarketingRange,
  admin: Admin = createAdminClient(),
): Promise<TrackedLinkRow[]> {
  const { data, error } = await admin.rpc("marketing_link_stats", {
    _from: range.from,
    _to: range.to,
    _include_internal: range.includeInternal,
    _tz: METRICS_TIMEZONE,
  });
  if (error) throw new Error(`marketing_link_stats: ${error.message}`);
  return parseTrackedLinks(data);
}

/** The waitlist now (no period): everybody, confirmed, with an account, invited, still to invite. */
export async function loadWaitlistOverview(
  includeInternal: boolean,
  admin: Admin = createAdminClient(),
): Promise<WaitlistOverview> {
  const { data, error } = await admin.rpc("marketing_waitlist_overview", {
    _include_internal: includeInternal,
  });
  if (error) throw new Error(`marketing_waitlist_overview: ${error.message}`);
  return parseWaitlistOverview(data);
}

/** Waitlist entries, new accounts and clicks per day of the period, every day present. */
export function marketingChart(rows: readonly MarketingRow[], range: MarketingRange): ChartData {
  const byDay = new Map(rows.map((row) => [row.key, row]));
  return {
    id: "marketing.by_day",
    xKind: "day",
    unit: "count",
    series: [
      { key: "waitlist", kind: "bar", color: "violet", label: { key: "marketing.series.waitlist" } },
      { key: "accounts", kind: "bar", color: "teal", label: { key: "marketing.series.accounts" } },
      { key: "clicks", kind: "line", color: "gold", label: { key: "marketing.series.clicks" }, hidden: true },
    ],
    rows: daysBetween(range.from, range.to).map((day) => {
      const row = byDay.get(day);
      return { x: day, waitlist: row?.waitlist ?? 0, accounts: row?.accounts ?? 0, clicks: row?.clicks ?? 0 };
    }),
  };
}

/** Everything the Sources tab shows, in one go. */
export async function loadMarketingSources(q: AdminQuery, group: "day" | "source" | "campaign" | "content") {
  const range = rangeOf(q);
  const [table, days] = await Promise.all([
    loadMarketingStats(range, group),
    group === "day" ? null : loadMarketingStats(range, "day"),
  ]);
  const daily = days ?? table;
  return { table, chart: marketingChart(daily, range), daily };
}

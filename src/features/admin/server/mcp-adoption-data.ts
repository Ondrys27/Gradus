import "server-only";
import type { Json } from "@/types/database";
import { METRICS_TIMEZONE } from "@/lib/analytics/metrics";
import { loadDailySeries } from "@/lib/analytics/metrics-query";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  byAi,
  byLevel,
  compareCosts,
  funnelByAi,
  shareOf,
  weeklyPoints,
  type AccountFilter,
  type AccountSort,
  type ClientCount,
  type CostComparison,
  type FunnelAi,
  type FunnelRow,
  type LevelKey,
  type AiKey,
  type StepRow,
} from "../mcp-adoption";
import type { ChartData } from "../types";
import { metricParams } from "../view-state";
import type { AdminQuery } from "./metrics-data";

/**
 * What the AI-connection page, its overview widget, the accounts' detail and
 * the connector's operator tool read (38.3): counts from metric_mcp_*,
 * server only after the admin guard. Never a call, a tool's input or an
 * answer: who is connected, which AI, how often and when last.
 */

const obj = (value: Json | undefined): Record<string, Json | undefined> =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};
const list = (value: Json | undefined): Record<string, Json | undefined>[] =>
  Array.isArray(value) ? value.map((item) => obj(item)) : [];
const num = (value: Json | undefined): number => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};
const text = (value: Json | undefined): string => (typeof value === "string" ? value : "");

export type McpAdoption = {
  /** Accounts active in the last 30 days (the denominator). */
  active: number;
  connected: number;
  used: number;
  connectedShare: number | null;
  usedShare: number | null;
  /** Accounts with a live connection, active or not. */
  accountsConnected: number;
  byAi: { ai: AiKey; accounts: number }[];
  byLevel: { level: LevelKey; accounts: number }[];
  costs: CostComparison;
};

export async function loadMcpAdoption(q: AdminQuery): Promise<McpAdoption> {
  const params = metricParams(q.view, q.range);
  const { data, error } = await createAdminClient().rpc("metric_mcp_adoption", {
    _include_internal: params.includeInternal ?? false,
    _segment: (params.segment ?? {}) as Json,
  });
  if (error) throw new Error(`metric_mcp_adoption: ${error.message}`);
  const row = obj(data);
  const active = num(row.active);
  const connected = num(row.connected);
  const used = num(row.used);
  const withGroup = obj(row.cost_with);
  const withoutGroup = obj(row.cost_without);
  return {
    active,
    connected,
    used,
    connectedShare: shareOf(connected, active),
    usedShare: shareOf(used, active),
    accountsConnected: num(row.accounts_connected),
    byAi: byAi(
      list(row.by_client).map((item): ClientCount => ({ client: text(item.client), accounts: num(item.accounts) })),
    ),
    byLevel: byLevel(list(row.by_level).map((item) => ({ level: text(item.level), accounts: num(item.accounts) }))),
    costs: compareCosts(
      { accounts: num(withGroup.accounts), usd: num(withGroup.usd) },
      { accounts: num(withoutGroup.accounts), usd: num(withoutGroup.usd) },
    ),
  };
}

/** The share of connected and of actively using accounts at the end of each week of the period in the top bar. */
export async function loadMcpTrend(q: AdminQuery): Promise<ChartData> {
  const params = metricParams(q.view, q.range);
  const series = await loadDailySeries(createAdminClient(), ["mcp_connected_share", "mcp_used_share"], {
    from: q.range.from,
    to: q.range.to,
    tz: METRICS_TIMEZONE,
    includeInternal: params.includeInternal ?? false,
    segment: params.segment ?? {},
  });
  const connected = weeklyPoints(series.mcp_connected_share ?? []);
  const used = new Map(weeklyPoints(series.mcp_used_share ?? []).map((point) => [point.week, point.value]));
  return {
    id: "mcp.adoption",
    xKind: "day",
    unit: "ratio",
    series: [
      { key: "mcp_connected_share", kind: "line", color: "violet" },
      { key: "mcp_used_share", kind: "line", color: "teal" },
    ],
    rows: connected.map((point) => ({
      x: point.x,
      mcp_connected_share: point.value,
      mcp_used_share: used.get(point.week) ?? null,
    })),
  };
}

export type McpFunnel = {
  shown: number;
  picked: number;
  connected: number;
  none: number;
  later: number;
  byAi: FunnelAi[];
};

/** The window of 38.2 over the range of the top bar: shown → picked → connected, by AI and step. */
export async function loadMcpFunnel(q: AdminQuery): Promise<McpFunnel> {
  const params = metricParams(q.view, q.range);
  const { data, error } = await createAdminClient().rpc("metric_mcp_funnel", {
    _from: q.range.from,
    _to: q.range.to,
    _include_internal: params.includeInternal ?? false,
    _segment: (params.segment ?? {}) as Json,
  });
  if (error) throw new Error(`metric_mcp_funnel: ${error.message}`);
  const row = obj(data);
  return {
    shown: num(row.shown),
    picked: num(row.picked),
    connected: num(row.connected),
    none: num(row.none),
    later: num(row.later),
    byAi: funnelByAi(
      list(row.clients).map(
        (item): FunnelRow => ({
          client: text(item.client),
          picked: num(item.picked),
          opened: num(item.opened),
          connected: num(item.connected),
        }),
      ),
      list(row.steps).map(
        (item): StepRow => ({ client: text(item.client), index: num(item.index), users: num(item.users) }),
      ),
    ),
  };
}

export type McpAccount = {
  userId: string;
  connected: boolean;
  clients: string[];
  ais: AiKey[];
  level: LevelKey | null;
  connectedAt: string | null;
  lastUsedAt: string | null;
  calls30d: number;
};

function accountOf(row: {
  user_id: string;
  connected: boolean;
  clients: string[] | null;
  level: string | null;
  connected_at: string | null;
  last_used_at: string | null;
  calls_30d: number | string | null;
}): McpAccount {
  const clients = row.clients ?? [];
  const ais = [...new Set(byAi(clients.map((client) => ({ client, accounts: 1 }))).map((item) => item.ai))];
  return {
    userId: row.user_id,
    connected: row.connected,
    clients,
    ais,
    level: row.level === "read" || row.level === "write" || row.level === "full" ? row.level : null,
    connectedAt: row.connected_at,
    lastUsedAt: row.last_used_at,
    calls30d: Number(row.calls_30d ?? 0),
  };
}

export const ACCOUNTS_PAGE = 25;

/** One page of the accounts (filter, sort and paging are the database's). */
export async function loadMcpAccounts(
  q: AdminQuery,
  options: { filter: AccountFilter; sort: AccountSort; page: number },
): Promise<{ rows: McpAccount[]; total: number }> {
  const params = metricParams(q.view, q.range);
  const { data, error } = await createAdminClient().rpc("metric_mcp_accounts", {
    _include_internal: params.includeInternal ?? false,
    _filter: options.filter,
    _sort: options.sort,
    _limit: ACCOUNTS_PAGE,
    _offset: options.page * ACCOUNTS_PAGE,
    _segment: (params.segment ?? {}) as Json,
  });
  if (error) throw new Error(`metric_mcp_accounts: ${error.message}`);
  const rows = data ?? [];
  return { rows: rows.map(accountOf), total: rows.length > 0 ? Number(rows[0].total) : 0 };
}

/** The same figures for one account (its detail in the administration); null if the account is unknown. */
export async function loadMcpAccount(userId: string): Promise<McpAccount | null> {
  const { data, error } = await createAdminClient().rpc("metric_mcp_accounts", {
    _include_internal: true,
    _filter: "all",
    _sort: "used",
    _limit: 1,
    _offset: 0,
    _user: userId,
  });
  if (error) throw new Error(`metric_mcp_accounts: ${error.message}`);
  const row = data?.[0];
  return row ? accountOf(row) : null;
}

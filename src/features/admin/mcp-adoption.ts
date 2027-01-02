import { AI_CLIENTS } from "@/features/mcp/connect/clients";
import { clientOfName } from "@/features/mcp/connect/logic";

/**
 * How many people have their AI connected to Gradus (MCP) and whether it
 * saves what the built-in Grady costs (38.3). Pure rules over the counts the
 * database returns (metric_mcp_adoption / _funnel / _accounts), so they can
 * be tested; never anything a connected AI did, only who is connected, which
 * AI and how often.
 *
 * Definitions, the same everywhere on the page:
 *   - active account = did something meaningful in the app in the last 30 days
 *     (the accounts MAU counts),
 *   - connected = a live connection (a grant nobody revoked),
 *   - actively used = a tool was called in the last 30 days.
 */

export const ACTIVE_DAYS = 30;

/** The AI of a connection by how the client named itself; `other` = not one with a guide. */
export type AiKey = "claude" | "chatgpt" | "mistral" | "cursor" | "other";
export const AI_KEYS: readonly AiKey[] = ["claude", "chatgpt", "mistral", "cursor", "other"];

export function aiOfClientName(clientName: string): AiKey {
  return (clientOfName(AI_CLIENTS, clientName)?.key as AiKey | undefined) ?? "other";
}

export function isAiKey(value: string): value is AiKey {
  return (AI_KEYS as readonly string[]).includes(value);
}

/** Part of whole as 0–1, null when there is nothing to divide by. */
export function shareOf(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 10_000) / 10_000 : null;
}

export type ClientCount = { client: string; accounts: number };

/**
 * Connections by AI. An account with two connections of different AIs is in
 * both rows (so the rows can add up to more than the accounts); within one AI
 * the names are summed, so an account with two of its connections counts twice
 * there too.
 */
export function byAi(rows: readonly ClientCount[]): { ai: AiKey; accounts: number }[] {
  const totals = new Map<AiKey, number>();
  for (const row of rows) {
    const ai = aiOfClientName(row.client);
    totals.set(ai, (totals.get(ai) ?? 0) + row.accounts);
  }
  return AI_KEYS.filter((ai) => totals.has(ai))
    .map((ai) => ({ ai, accounts: totals.get(ai) ?? 0 }))
    .sort((a, b) => b.accounts - a.accounts || AI_KEYS.indexOf(a.ai) - AI_KEYS.indexOf(b.ai));
}

export const LEVEL_ORDER = ["read", "write", "full"] as const;
export type LevelKey = (typeof LEVEL_ORDER)[number];

/** Accounts by the highest level of their connections, every level present. */
export function byLevel(rows: readonly { level: string; accounts: number }[]): { level: LevelKey; accounts: number }[] {
  return LEVEL_ORDER.map((level) => ({
    level,
    accounts: rows.filter((row) => row.level === level).reduce((sum, row) => sum + row.accounts, 0),
  }));
}

export type DayValue = { day: string; value: number | null };

/** Monday of the ISO week of a calendar day (YYYY-MM-DD). */
function weekStart(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return date.toISOString().slice(0, 10);
}

/**
 * Days into weeks: the value at the end of each week (the last day with a
 * value; the running week ends today). A share is a state, not a sum, so the
 * week shows where it stood when the week closed. `x` is that last day.
 */
export function weeklyPoints(points: readonly DayValue[]): { week: string; x: string; value: number | null }[] {
  const weeks = new Map<string, { x: string; value: number | null }>();
  for (const point of [...points].sort((a, b) => (a.day < b.day ? -1 : 1))) {
    if (point.value === null) continue;
    weeks.set(weekStart(point.day), { x: point.day, value: point.value });
  }
  return [...weeks.entries()].map(([week, last]) => ({ week, ...last }));
}

export type CostGroup = { accounts: number; usd: number };

/** Below this many accounts in a group the comparison is too thin to read anything from. */
export const MIN_GROUP = 5;

export type CostComparison = {
  withAccounts: number;
  withoutAccounts: number;
  /** Average built-in Grady cost of the last 30 days per active account, USD; null without accounts. */
  avgWith: number | null;
  avgWithout: number | null;
  /** (without − with) × accounts with a connection, never below 0; null when a group is empty. */
  estimatedSavingUsd: number | null;
  /** False while a group has fewer than MIN_GROUP accounts. */
  reliable: boolean;
};

/**
 * The two groups side by side and the estimate from their difference. It is
 * a comparison of two groups of people, not a proof: who connects an AI is
 * not chosen by chance (heavier or lighter users may be the ones who do).
 */
export function compareCosts(withConnection: CostGroup, without: CostGroup): CostComparison {
  const avg = (group: CostGroup) => (group.accounts > 0 ? group.usd / group.accounts : null);
  const avgWith = avg(withConnection);
  const avgWithout = avg(without);
  return {
    withAccounts: withConnection.accounts,
    withoutAccounts: without.accounts,
    avgWith,
    avgWithout,
    estimatedSavingUsd:
      avgWith === null || avgWithout === null
        ? null
        : Math.max(0, avgWithout - avgWith) * withConnection.accounts,
    reliable: withConnection.accounts >= MIN_GROUP && without.accounts >= MIN_GROUP,
  };
}

export type FunnelRow = { client: string; picked: number; opened: number; connected: number };
export type StepRow = { client: string; index: number; users: number };

export type FunnelAi = {
  ai: AiKey;
  picked: number;
  opened: number;
  connected: number;
  /** People reaching each step of the guide, by step number (from 1), in order. */
  steps: { step: number; users: number }[];
  /** Where most people drop: a step of the guide, or the last one to connecting. */
  worst: { from: number | "picked"; to: number | "connected"; lost: number } | null;
};

/**
 * The window of 38.2 per AI: picked → opened the service → steps of the
 * guide → connected, and the transition that loses the most people. The
 * steps arrive as distinct people per step index (0-based in the events).
 */
export function funnelByAi(clients: readonly FunnelRow[], steps: readonly StepRow[]): FunnelAi[] {
  const result = new Map<AiKey, FunnelAi>();
  const entry = (ai: AiKey): FunnelAi => {
    const existing = result.get(ai);
    if (existing) return existing;
    const created: FunnelAi = { ai, picked: 0, opened: 0, connected: 0, steps: [], worst: null };
    result.set(ai, created);
    return created;
  };
  for (const row of clients) {
    if (!isAiKey(row.client)) continue;
    const target = entry(row.client);
    target.picked += row.picked;
    target.opened += row.opened;
    target.connected += row.connected;
  }
  for (const row of steps) {
    if (!isAiKey(row.client)) continue;
    const target = entry(row.client);
    const step = row.index + 1;
    const found = target.steps.find((item) => item.step === step);
    if (found) found.users += row.users;
    else target.steps.push({ step, users: row.users });
  }
  for (const target of result.values()) {
    target.steps.sort((a, b) => a.step - b.step);
    const chain: { id: number | "picked" | "connected"; users: number }[] = [
      { id: "picked", users: target.picked },
      ...target.steps.map((item) => ({ id: item.step, users: item.users })),
      { id: "connected", users: target.connected },
    ];
    let worst: FunnelAi["worst"] = null;
    for (let i = 1; i < chain.length; i += 1) {
      const lost = chain[i - 1].users - chain[i].users;
      if (lost > 0 && (!worst || lost > worst.lost)) {
        worst = {
          from: chain[i - 1].id as number | "picked",
          to: chain[i].id as number | "connected",
          lost,
        };
      }
    }
    target.worst = worst;
  }
  return AI_KEYS.filter((ai) => result.has(ai)).map((ai) => result.get(ai)!);
}

export const ACCOUNT_FILTERS = ["all", "connected", "not_connected", "used", "idle"] as const;
export type AccountFilter = (typeof ACCOUNT_FILTERS)[number];
export const ACCOUNT_SORTS = ["used", "calls", "connected"] as const;
export type AccountSort = (typeof ACCOUNT_SORTS)[number];

export function parseAccountFilter(value: string | undefined): AccountFilter {
  return ACCOUNT_FILTERS.find((item) => item === value) ?? "all";
}
export function parseAccountSort(value: string | undefined): AccountSort {
  return ACCOUNT_SORTS.find((item) => item === value) ?? "used";
}

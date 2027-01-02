import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { totalOf } from "@/features/admin/marketing";
import { loadMarketingStats, loadTrackedLinks } from "@/features/admin/server/marketing-data";
import { loadMcpAdoption, loadMcpFunnel, loadMcpTrend } from "@/features/admin/server/mcp-adoption-data";
import { DEFAULT_VIEW } from "@/features/admin/view-state";
import { fullLink, linkSlug, LINK_SLUG, shortLink, targetPath } from "@/features/marketing/attribution/links";
import { metricsToday } from "@/lib/analytics/metrics";
import { trackLater } from "@/lib/analytics/track";
import type { Database } from "@/types/database";
import type { McpLevel } from "../levels";
import {
  createLinkInput,
  linkStatsInput,
  operatorPeriod,
  operatorToolAllowed,
  operatorKey,
  operatorToolInput,
  rate,
  statsInput,
  type OperatorTool,
} from "../operator-tools";
import { errorMessage, toolError, toolResult, type McpToolResult } from "../output";
import { recordCall, type GrantRow } from "./store";

type Admin = SupabaseClient<Database>;

/**
 * The operator's tools of the connector (34.3), only for an account that
 * holds the owner or admin role of the app, read from user_roles on every
 * request (a removed administrator loses them at once). They use the admin
 * client like the administration does, return counts only, and every call
 * is in admin_audit (`marketing.mcp`) and mcp_calls.
 */

/** Whether the connected account is the owner or an administrator of Gradus. */
export async function isOperator(admin: Admin, userId: string): Promise<boolean> {
  try {
    const results = await Promise.all(
      (["owner", "admin"] as const).map((role) => admin.rpc("has_role", { _user_id: userId, _role: role })),
    );
    return results.some(({ data, error }) => !error && data === true);
  } catch (error) {
    console.error("mcp: operator check failed", error);
    return false;
  }
}

async function audit(admin: Admin, userId: string, tool: OperatorTool) {
  const { error } = await admin
    .from("admin_audit")
    .insert({ user_id: userId, kind: "view", target: "marketing.mcp", detail: { tool } });
  if (error) console.error("mcp: operator audit failed", error.message);
  return !error;
}

async function run(admin: Admin, grant: GrantRow, name: OperatorTool, input: unknown, origin: string) {
  const today = metricsToday();
  if (name === "create_tracked_link") {
    const value = createLinkInput.parse(input);
    const campaign = linkSlug(value.campaign);
    const content = linkSlug(value.content ?? "") || null;
    if (!LINK_SLUG.test(campaign) || (content !== null && !LINK_SLUG.test(content))) {
      return toolError("invalid", "The campaign and content must have letters or digits (they are kept as keys like launch-december).");
    }
    const target = targetPath(value.page ?? "home", value.language ?? "cs");
    const { data, error } = await admin.rpc("tracked_link_create", {
      _by: grant.user_id,
      _channel: value.channel,
      _campaign: campaign,
      _content: content as string,
      _target: target,
      _via: "mcp",
    });
    if (error) {
      if (error.code === "42501") return toolError("forbidden", errorMessage("forbidden"));
      if (error.code === "22023") return toolError("invalid", errorMessage("invalid"));
      throw error;
    }
    const created = (data ?? {}) as { code?: string; created?: boolean };
    if (!created.code) throw new Error("tracked_link_create returned no code");
    trackLater(
      "marketing_link_created",
      { channel: value.channel, via: "mcp", reused: created.created === false },
      { userId: grant.user_id },
    );
    const link = { channel: value.channel, campaign, content, code: created.code, target };
    return {
      code: created.code,
      created: created.created !== false,
      channel: value.channel,
      campaign,
      content,
      page: target,
      shortLink: shortLink(origin, created.code),
      fullLink: fullLink(origin, link),
    };
  }

  const parsed = linkStatsInput.parse(input ?? {});
  const period = operatorPeriod(parsed, today);
  if (!period) return toolError("invalid", "The period is not valid: from ≤ to, days as YYYY-MM-DD, at most 400 days.");
  const range = { ...period, includeInternal: parsed.includeTests === true };
  await audit(admin, grant.user_id, name);

  if (name === "mcp_adoption_stats") {
    // The same loaders as Administration → AI and Grady → AI connection (38.3).
    const q = {
      view: { ...DEFAULT_VIEW, internal: range.includeInternal },
      range: period,
      previous: null,
      today,
    };
    const [adoption, funnel, trend] = await Promise.all([loadMcpAdoption(q), loadMcpFunnel(q), loadMcpTrend(q)]);
    const percent = (share: number | null) => (share === null ? null : Math.round(share * 1000) / 10);
    const cost = adoption.costs;
    return {
      period,
      includesTests: range.includeInternal,
      definitions:
        "Active = did something in the app in the last 30 days; connected = a live connection of an AI; actively using = a tool was called in the last 30 days.",
      now: {
        activeAccounts: adoption.active,
        connected: adoption.connected,
        connectedPercent: percent(adoption.connectedShare),
        activelyUsing: adoption.used,
        activelyUsingPercent: percent(adoption.usedShare),
        accountsConnectedInTotal: adoption.accountsConnected,
      },
      byAi: adoption.byAi,
      byLevel: adoption.byLevel,
      weeks: trend.rows.map((row) => ({
        weekEnding: row.x,
        connectedPercent: percent(typeof row.mcp_connected_share === "number" ? row.mcp_connected_share : null),
        activelyUsingPercent: percent(typeof row.mcp_used_share === "number" ? row.mcp_used_share : null),
      })),
      window: {
        shown: funnel.shown,
        aiPicked: funnel.picked,
        connected: funnel.connected,
        saidNoAi: funnel.none,
        notNow: funnel.later,
        byAi: funnel.byAi,
      },
      costs: {
        note: "Comparison of two groups of accounts over 30 days, not a proof: who connects an AI is not random.",
        withConnection: { accounts: cost.withAccounts, averageUsd: cost.avgWith },
        withoutConnection: { accounts: cost.withoutAccounts, averageUsd: cost.avgWithout },
        estimatedSavingUsdPerMonth: cost.estimatedSavingUsd,
        reliable: cost.reliable,
      },
    };
  }

  if (name === "link_stats") {
    const links = await loadTrackedLinks(range, admin);
    return {
      period,
      includesTests: range.includeInternal,
      links: links.map((link) => ({
        code: link.code,
        shortLink: shortLink(origin, link.code),
        channel: link.channel,
        campaign: link.campaign,
        content: link.content,
        page: link.targetPath,
        created: link.createdAt.slice(0, 10),
        clicks: link.clicks,
        waitlist: link.waitlist,
        accounts: link.accounts,
        paying: link.paying,
        clickToWaitlistPercent: rate(link.waitlist, link.clicks),
        waitlistToAccountPercent: rate(link.accounts, link.waitlist),
        accountToPayingPercent: rate(link.paying, link.accounts),
      })),
    };
  }

  const groupBy = statsInput.parse(input ?? {}).groupBy ?? "source";
  const rows = await loadMarketingStats(range, groupBy, admin);
  const total = totalOf(rows);
  if (name === "waitlist_stats") {
    return {
      period,
      groupBy,
      includesTests: range.includeInternal,
      total: { joined: total.waitlist, confirmed: total.confirmed, withAccount: total.withAccount },
      rows: rows
        .filter((row) => row.waitlist > 0 || row.clicks > 0)
        .map((row) => ({
          key: operatorKey(row.key),
          joined: row.waitlist,
          confirmed: row.confirmed,
          withAccount: row.withAccount,
          clicks: row.clicks,
        })),
    };
  }
  return {
    period,
    groupBy,
    includesTests: range.includeInternal,
    total: { accounts: total.accounts, paying: total.paying },
    rows: rows
      .filter((row) => row.accounts > 0)
      .map((row) => ({
        key: operatorKey(row.key),
        accounts: row.accounts,
        paying: row.paying,
        payingPercent: rate(row.paying, row.accounts),
      })),
  };
}

/**
 * One call of an operator's tool. A connection of someone who is not the
 * operator gets "no such tool", as if it did not exist.
 */
export async function callOperatorTool(
  admin: Admin,
  grant: GrantRow,
  operator: boolean,
  name: OperatorTool,
  input: unknown,
  origin: string,
): Promise<McpToolResult> {
  const level = grant.level as McpLevel;
  const toolLevel = name === "create_tracked_link" ? "write" : "read";
  if (!operator) return toolError("unknownTool", errorMessage("unknownTool"));
  if (!operatorToolAllowed(name, level)) {
    await recordCall(admin, grant, { tool: name, level: toolLevel, ok: false, error: "insufficientLevel" });
    return toolError("insufficientLevel", errorMessage("insufficientLevel"));
  }
  const parsed = operatorToolInput(name).safeParse(input ?? {});
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ");
    return toolError("invalid", detail || errorMessage("invalid"));
  }
  try {
    const data = await run(admin, grant, name, parsed.data, origin);
    if (data && typeof data === "object" && "isError" in data && data.isError) {
      await recordCall(admin, grant, { tool: name, level: toolLevel, ok: false, error: "invalid" });
      return data as McpToolResult;
    }
    await recordCall(admin, grant, { tool: name, level: toolLevel, ok: true });
    trackLater("mcp_tool_called", { tool: name, level: toolLevel, ok: true }, { userId: grant.user_id });
    return toolResult(name, data, { origin });
  } catch (error) {
    console.error(`mcp operator tool ${name} failed`, error);
    await recordCall(admin, grant, { tool: name, level: toolLevel, ok: false, error: "failed" });
    trackLater("mcp_tool_called", { tool: name, level: toolLevel, ok: false }, { userId: grant.user_id });
    return toolError("failed", "Gradus could not answer right now; try again.");
  }
}

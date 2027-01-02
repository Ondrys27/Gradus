import { beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_KEY, OPERATOR_TOOLS, operatorKey, operatorPeriod, operatorTools, rate } from "./operator-tools";

vi.mock("server-only", () => ({}));
const calls = vi.hoisted(() => ({ recorded: [] as Array<Record<string, unknown>>, rpc: [] as string[] }));
vi.mock("./server/store", () => ({
  recordCall: async (_admin: unknown, _grant: unknown, call: Record<string, unknown>) => {
    calls.recorded.push(call);
  },
}));
vi.mock("@/lib/analytics/track", () => ({ trackLater: () => {} }));
vi.mock("@/features/admin/server/marketing-data", () => ({
  loadMarketingStats: async (_range: unknown, group: string) => [
    { key: group === "source" ? "instagram" : "launch", clicks: 4, waitlist: 3, confirmed: 2, withAccount: 1, accounts: 2, paying: 1 },
    { key: "direct", clicks: 0, waitlist: 0, confirmed: 0, withAccount: 0, accounts: 1, paying: 0 },
  ],
  loadTrackedLinks: async () => [
    {
      id: "l1",
      code: "ab12cd",
      channel: "instagram",
      campaign: "launch",
      content: null,
      targetPath: "/",
      createdAt: "2026-12-01T10:00:00Z",
      clicks: 10,
      waitlist: 4,
      accounts: 2,
      paying: 1,
    },
  ],
}));

vi.mock("@/features/admin/server/mcp-adoption-data", () => ({
  loadMcpAdoption: async () => ({
    active: 10,
    connected: 4,
    used: 2,
    connectedShare: 0.4,
    usedShare: 0.2,
    accountsConnected: 5,
    byAi: [{ ai: "claude", accounts: 4 }],
    byLevel: [{ level: "write", accounts: 4 }],
    costs: { withAccounts: 4, withoutAccounts: 6, avgWith: 0.5, avgWithout: 1, estimatedSavingUsd: 2, reliable: false },
  }),
  loadMcpFunnel: async () => ({ shown: 8, picked: 6, connected: 4, none: 1, later: 1, byAi: [] }),
  loadMcpTrend: async () => ({
    rows: [{ x: "2026-12-06", mcp_connected_share: 0.25, mcp_used_share: 0.125 }],
  }),
}));

const { callOperatorTool } = await import("./server/operator");

const ORIGIN = "https://gradusgo.com";
const grant = (level: string) =>
  ({ id: "g1", user_id: "u1", space_id: "u1", level }) as unknown as Parameters<typeof callOperatorTool>[1];
const admin = {
  from: () => ({ insert: async () => ({ error: null }) }),
  rpc: async (name: string) => {
    calls.rpc.push(name);
    return { data: { code: "xy34zw", created: true }, error: null };
  },
} as unknown as Parameters<typeof callOperatorTool>[0];

beforeEach(() => {
  calls.recorded.length = 0;
  calls.rpc.length = 0;
});

describe("the operator's tools", () => {
  it("are listed for reading at every level, making a link only with write", () => {
    expect(operatorTools("read").map((tool) => tool.name)).toEqual([
      "waitlist_stats",
      "signup_stats",
      "link_stats",
      "mcp_adoption_stats",
    ]);
    expect(operatorTools("write").map((tool) => tool.name)).toEqual([...OPERATOR_TOOLS]);
    for (const tool of operatorTools("full")) {
      expect(tool.description).toMatch(/operator only/i);
      expect(tool.inputSchema.type).toBe("object");
    }
  });

  it("take the last 30 days by default and refuse odd periods", () => {
    expect(operatorPeriod({}, "2026-12-03")).toEqual({ from: "2026-11-04", to: "2026-12-03" });
    expect(operatorPeriod({ from: "2026-12-01", to: "2026-12-31" }, "2026-12-03")).toEqual({
      from: "2026-12-01",
      to: "2026-12-03",
    });
    expect(operatorPeriod({ from: "2026-12-05", to: "2026-12-01" }, "2026-12-03")).toBeNull();
    expect(operatorPeriod({ from: "2026-02-30" }, "2026-12-03")).toBeNull();
    expect(operatorPeriod({ from: "2024-01-01" }, "2026-12-03")).toBeNull();
    expect(rate(1, 3)).toBe(33.3);
    // A visitor can put anything into ?utm_campaign=, an e-mail never leaves as a key.
    expect(operatorKey("jana@example.com")).toBe(HIDDEN_KEY);
    expect(operatorKey("launch")).toBe("launch");
    expect(operatorKey(null)).toBeNull();
    expect(rate(1, 0)).toBeNull();
  });

  it("do not exist for someone who is not the operator", async () => {
    const result = await callOperatorTool(admin, grant("full"), false, "signup_stats", {}, ORIGIN);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ error: "unknownTool" });
    expect(calls.rpc).toEqual([]);
  });

  it("answer with counts only, never an e-mail", async () => {
    const waitlist = await callOperatorTool(admin, grant("read"), true, "waitlist_stats", { groupBy: "source" }, ORIGIN);
    const data = (waitlist.structuredContent as { result: Record<string, unknown> }).result;
    expect(data).toMatchObject({
      groupBy: "source",
      total: { joined: 3, confirmed: 2, withAccount: 1 },
      rows: [{ key: "instagram", joined: 3, confirmed: 2, withAccount: 1, clicks: 4 }],
    });
    const signups = await callOperatorTool(admin, grant("read"), true, "signup_stats", { groupBy: "campaign" }, ORIGIN);
    expect((signups.structuredContent as { result: Record<string, unknown> }).result).toMatchObject({
      total: { accounts: 3, paying: 1 },
      rows: [
        { key: "launch", accounts: 2, paying: 1, payingPercent: 50 },
        { key: "direct", accounts: 1, paying: 0, payingPercent: 0 },
      ],
    });
    const links = await callOperatorTool(admin, grant("read"), true, "link_stats", {}, ORIGIN);
    expect(JSON.stringify(links)).toContain(`${ORIGIN}/x/ab12cd`);
    expect(JSON.stringify([waitlist, signups, links])).not.toMatch(/@[a-z]/);
    expect(calls.recorded.map((call) => call.ok)).toEqual([true, true, true]);
  });

  it("count how many have an AI connected, with the cost comparison, and nothing personal", async () => {
    const result = await callOperatorTool(admin, grant("read"), true, "mcp_adoption_stats", {}, ORIGIN);
    const data = (result.structuredContent as { result: Record<string, unknown> }).result;
    expect(data).toMatchObject({
      now: { activeAccounts: 10, connected: 4, connectedPercent: 40, activelyUsing: 2, activelyUsingPercent: 20 },
      byAi: [{ ai: "claude", accounts: 4 }],
      weeks: [{ weekEnding: "2026-12-06", connectedPercent: 25, activelyUsingPercent: 12.5 }],
      window: { shown: 8, aiPicked: 6, connected: 4 },
      costs: { estimatedSavingUsdPerMonth: 2, reliable: false },
    });
    expect(JSON.stringify(result)).not.toMatch(/@[a-z]/);
    expect(calls.recorded.map((call) => call.ok)).toEqual([true]);
    const stranger = await callOperatorTool(admin, grant("read"), false, "mcp_adoption_stats", {}, ORIGIN);
    expect(stranger.structuredContent).toMatchObject({ error: "unknownTool" });
  });

  it("make a link only with write access, as the connected operator", async () => {
    const refused = await callOperatorTool(
      admin,
      grant("read"),
      true,
      "create_tracked_link",
      { channel: "instagram", campaign: "Launch" },
      ORIGIN,
    );
    expect(refused.structuredContent).toMatchObject({ error: "insufficientLevel" });
    const made = await callOperatorTool(
      admin,
      grant("write"),
      true,
      "create_tracked_link",
      { channel: "instagram", campaign: "Launch Dec", content: "Video Boss Employee" },
      ORIGIN,
    );
    expect((made.structuredContent as { result: Record<string, unknown> }).result).toMatchObject({
      code: "xy34zw",
      campaign: "launch-dec",
      content: "video-boss-employee",
      shortLink: `${ORIGIN}/x/xy34zw`,
      fullLink: `${ORIGIN}/?utm_source=instagram&utm_medium=social&utm_campaign=launch-dec&utm_content=video-boss-employee&utm_id=xy34zw`,
    });
    expect(calls.rpc).toEqual(["tracked_link_create"]);
    const invalid = await callOperatorTool(admin, grant("write"), true, "create_tracked_link", { channel: "myspace", campaign: "x" }, ORIGIN);
    expect(invalid.structuredContent).toMatchObject({ error: "invalid" });
  });
});

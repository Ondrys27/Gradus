import { describe, expect, it } from "vitest";
import {
  aiOfClientName,
  byAi,
  byLevel,
  compareCosts,
  funnelByAi,
  parseAccountFilter,
  parseAccountSort,
  shareOf,
  weeklyPoints,
} from "./mcp-adoption";

describe("the AI of a connection", () => {
  it("knows the services with a guide by how the client names itself", () => {
    expect(aiOfClientName("Claude")).toBe("claude");
    expect(aiOfClientName("ChatGPT")).toBe("chatgpt");
    expect(aiOfClientName("Some new client")).toBe("other");
  });

  it("sums the names of one AI and sorts by the accounts", () => {
    const rows = byAi([
      { client: "ChatGPT", accounts: 2 },
      { client: "Claude", accounts: 3 },
      { client: "Claude Code", accounts: 1 },
      { client: "Unknown", accounts: 1 },
    ]);
    expect(rows[0]).toEqual({ ai: "claude", accounts: expect.any(Number) });
    expect(rows.find((row) => row.ai === "chatgpt")?.accounts).toBe(2);
    expect(rows.find((row) => row.ai === "other")?.accounts).toBe(1);
    expect(rows.map((row) => row.accounts)).toEqual([...rows.map((row) => row.accounts)].sort((a, b) => b - a));
  });

  it("gives every level, also the empty ones", () => {
    expect(byLevel([{ level: "write", accounts: 2 }])).toEqual([
      { level: "read", accounts: 0 },
      { level: "write", accounts: 2 },
      { level: "full", accounts: 0 },
    ]);
  });
});

describe("shares and weeks", () => {
  it("does not divide by nothing", () => {
    expect(shareOf(1, 0)).toBeNull();
    expect(shareOf(1, 3)).toBe(0.3333);
  });

  it("shows where a share stood when each week closed", () => {
    // 2026-12-14 is a Monday.
    const points = [
      { day: "2026-12-14", value: 0.1 },
      { day: "2026-12-20", value: 0.2 },
      { day: "2026-12-21", value: 0.25 },
      { day: "2026-12-23", value: 0.3 },
      { day: "2026-12-24", value: null },
    ];
    expect(weeklyPoints(points)).toEqual([
      { week: "2026-12-14", x: "2026-12-20", value: 0.2 },
      { week: "2026-12-21", x: "2026-12-23", value: 0.3 },
    ]);
  });
});

describe("the cost comparison", () => {
  it("estimates the saving from the difference of the two groups", () => {
    const result = compareCosts({ accounts: 10, usd: 5 }, { accounts: 20, usd: 20 });
    expect(result.avgWith).toBe(0.5);
    expect(result.avgWithout).toBe(1);
    expect(result.estimatedSavingUsd).toBe(5);
    expect(result.reliable).toBe(true);
  });

  it("never claims a saving when the connected cost more", () => {
    expect(compareCosts({ accounts: 6, usd: 12 }, { accounts: 6, usd: 6 }).estimatedSavingUsd).toBe(0);
  });

  it("says nothing with an empty group and marks thin ones", () => {
    const empty = compareCosts({ accounts: 0, usd: 0 }, { accounts: 9, usd: 9 });
    expect(empty.estimatedSavingUsd).toBeNull();
    expect(empty.avgWith).toBeNull();
    expect(compareCosts({ accounts: 2, usd: 1 }, { accounts: 9, usd: 9 }).reliable).toBe(false);
  });
});

describe("the window's funnel", () => {
  it("finds where most people drop for each AI", () => {
    const rows = funnelByAi(
      [
        { client: "claude", picked: 10, opened: 8, connected: 6 },
        { client: "chatgpt", picked: 5, opened: 4, connected: 1 },
      ],
      [
        { client: "claude", index: 0, users: 9 },
        { client: "claude", index: 1, users: 7 },
        { client: "chatgpt", index: 0, users: 5 },
        { client: "chatgpt", index: 1, users: 4 },
        { client: "chatgpt", index: 2, users: 1 },
      ],
    );
    const claude = rows.find((row) => row.ai === "claude");
    expect(claude?.steps).toEqual([
      { step: 1, users: 9 },
      { step: 2, users: 7 },
    ]);
    // 10 → 9 → 7 → 6: the biggest loss is between steps 1 and 2.
    expect(claude?.worst).toEqual({ from: 1, to: 2, lost: 2 });
    // 5 → 5 → 4 → 1 → 1: the loss is from step 2 to step 3.
    expect(rows.find((row) => row.ai === "chatgpt")?.worst).toEqual({ from: 2, to: 3, lost: 3 });
  });

  it("has no worst point when nobody drops and ignores unknown services", () => {
    const rows = funnelByAi([{ client: "claude", picked: 2, opened: 2, connected: 2 }, { client: "x", picked: 1, opened: 0, connected: 0 }], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].worst).toBeNull();
  });
});

describe("the list's address", () => {
  it("falls back to the defaults", () => {
    expect(parseAccountFilter("idle")).toBe("idle");
    expect(parseAccountFilter("nope")).toBe("all");
    expect(parseAccountSort(undefined)).toBe("used");
    expect(parseAccountSort("calls")).toBe("calls");
  });
});

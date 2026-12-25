import { describe, expect, it } from "vitest";
import { averageWithoutFiles, cacheShareOf, lastWeek, overTarget, toChatMessageCosts } from "./chat-costs";
import { attentionOf, chatOverTarget, hasNews, type DigestFacts } from "./digest/facts";

const costs = (over: Partial<Parameters<typeof toChatMessageCosts>[0]> = {}) =>
  toChatMessageCosts({
    messages: 4,
    with_files: 1,
    avg_usd: 0.14,
    avg_with_files_usd: 0.1478,
    max_usd: 0.1478,
    max_user_id: "u",
    max_at: "2026-11-27T21:51:54Z",
    input_tokens: 1350,
    cache_read_tokens: 144_237,
    cache_write_tokens: 137_061,
    output_tokens: 3_195,
    ...over,
  } as never);

describe("what a chat message costs in the administration (31.1)", () => {
  it("counts the cache share of the prompt", () => {
    expect(cacheShareOf({ input: 0, cacheRead: 0, cacheWrite: 0 })).toBeNull();
    expect(cacheShareOf({ input: 10, cacheRead: 80, cacheWrite: 10 })).toBe(0.8);
  });

  it("compares an ordinary message and one with a file each with its own target", () => {
    const vasa = costs();
    // (0.14 × 4 − 0.1478) / 3
    expect(averageWithoutFiles(vasa)).toBeCloseTo(0.1374, 4);
    expect(overTarget(vasa)).toBe(true);
    const fixed = costs({ avg_usd: 0.005, avg_with_files_usd: 0.012, max_usd: 0.012 });
    expect(overTarget(fixed)).toBe(false);
    expect(lastWeek("2026-11-30")).toEqual({ from: "2026-11-24", to: "2026-11-30" });
  });

  it("puts a message over the target into the daily summary", () => {
    const facts = {
      day: "2026-11-27",
      newUsers: { value: 0, dayBefore: 0, weekAgo: 0 },
      activeUsers: { value: 2, dayBefore: 2, weekAgo: 2 },
      money: { testMode: false, revenue: [], started: 0, cancelled: 0 },
      ai: { spentUsd: 0.4, dayBeforeUsd: 0.2, perActiveUsd: null, perActiveDayBeforeUsd: null, chat: costs() },
      errors: { newGroups: 0, occurrences: 0, top: [], resolved: 0 },
      feedback: { reports: 0, ideas: 0, survey: 0 },
      waiting: { errors: 0, reports: 0, payouts: 0, draft: 0 },
      health: [],
    } satisfies DigestFacts;
    expect(chatOverTarget(facts.ai.chat)).toMatchObject({ files: false, target: 0.01 });
    expect(attentionOf(facts, { money: true })).toMatchObject({
      kind: "issues",
      items: [{ kind: "chatCost", files: false }],
    });
    expect(hasNews(facts, { money: true })).toBe(true);
    // Who may not see money gets no money reason.
    expect(attentionOf(facts, { money: false }).kind).toBe("calm");
    const calm = { ...facts, ai: { ...facts.ai, chat: costs({ avg_usd: 0.004, avg_with_files_usd: 0.02 }) } };
    expect(chatOverTarget(calm.ai.chat)).toBeNull();
  });
});

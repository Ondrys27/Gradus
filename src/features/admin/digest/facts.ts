/**
 * The daily summary "Gradus včera" to administrators (30.1), without I/O:
 * what one day looked like, what deserves a sentence, whether a day is
 * quiet, and when each administrator gets it. The numbers come from what the
 * administration already counts (server/load-facts.ts); nothing is counted a
 * second way, no model is called.
 */

import type { TrackedIssue } from "../health-issues";
import { averageWithoutFiles, overTarget, type ChatMessageCosts } from "../chat-costs";
import { CHAT_ATTACHMENT_TARGET_USD, CHAT_MESSAGE_TARGET_USD } from "@/features/grady/chat-settings";

/** A count of the day with the day before and the same weekday a week before. */
export type DayTrend = { value: number; dayBefore: number; weekAgo: number };

export type DigestRevenue = { currency: string; value: number; dayBefore: number };

export type DigestFacts = {
  /** The reported day, ISO, in the zone of the metrics. */
  day: string;
  newUsers: DayTrend;
  activeUsers: DayTrend;
  money: {
    /** Stripe's test mode: the numbers are the internal accounts' test payments. */
    testMode: boolean;
    /** Per currency (currencies never add up). */
    revenue: DigestRevenue[];
    started: number;
    cancelled: number;
  };
  ai: {
    spentUsd: number;
    dayBeforeUsd: number;
    /** Spend over the day's active users; null without any. */
    perActiveUsd: number | null;
    perActiveDayBeforeUsd: number | null;
    /** The day's chat messages (31.1): how many and what one cost; null when not read. */
    chat?: ChatMessageCosts | null;
  };
  errors: {
    newGroups: number;
    occurrences: number;
    top: { code: string; message: string; occurrences: number }[];
    resolved: number;
  };
  feedback: { reports: number; ideas: number; survey: number };
  /**
   * Where people came from (34.3): the day's new waitlist entries and new
   * accounts and the sources with the most of both; absent when not read.
   */
  marketing?: {
    waitlist: number;
    accounts: number;
    top: { source: string; count: number }[];
  } | null;
  /** What waits for an administrator's decision now. */
  waiting: { errors: number; reports: number; payouts: number; draft: number };
  /**
   * Problems of System health to say today (36.8), each with when it began;
   * one that was said lately is not here but in `healthQuiet`.
   */
  health: TrackedIssue[];
  /** Problems still there that the summary said this week and does not repeat. */
  healthQuiet?: number;
};

/** The parts of the summary only who may see money gets (adminCan "viewMoney"). */
export type DigestAudience = { money: boolean };

/** One thing that needs somebody's attention (36.8); the subject counts them. */
export type AttentionItem =
  | { kind: "health"; issue: TrackedIssue }
  | { kind: "newErrors"; count: number; code: string }
  | { kind: "cancelled"; count: number }
  | { kind: "chatCost"; value: number; target: number; files: boolean };

/** What the one sentence on top says, chosen by rules from the numbers. */
export type Attention =
  | { kind: "issues"; items: AttentionItem[] }
  | { kind: "signups"; value: number; previous: number; versus: "dayBefore" | "weekAgo" }
  | { kind: "active"; value: number; previous: number; versus: "dayBefore" | "weekAgo" }
  | { kind: "aiCost"; value: number; previous: number }
  | { kind: "reports"; count: number }
  | { kind: "calm" };

/**
 * The day's chat message over its target (31.1): the average ordinary message
 * over CHAT_MESSAGE_TARGET_USD, or the average message with a file over
 * CHAT_ATTACHMENT_TARGET_USD. Null when it is within both or there was none.
 */
export function chatOverTarget(
  chat: ChatMessageCosts | null | undefined,
): { value: number; target: number; files: boolean } | null {
  if (!chat || chat.messages === 0 || !overTarget(chat)) return null;
  const plain = averageWithoutFiles(chat);
  if (plain !== null && plain > CHAT_MESSAGE_TARGET_USD) {
    return { value: plain, target: CHAT_MESSAGE_TARGET_USD, files: false };
  }
  return { value: chat.avgWithFilesUsd ?? 0, target: CHAT_ATTACHMENT_TARGET_USD, files: true };
}

/** A change is worth a sentence from this relative size and this absolute size. */
export const CHANGE_MIN_RATIO = 0.25;
export const CHANGE_MIN_ABSOLUTE = 3;

/** -1…∞ relative change, or null when there was nothing before. */
export function relativeChange(value: number, previous: number): number | null {
  if (previous === 0) return value === 0 ? 0 : null;
  return (value - previous) / previous;
}

function biggest(trend: DayTrend): { previous: number; versus: "dayBefore" | "weekAgo"; size: number } | null {
  const options = (["dayBefore", "weekAgo"] as const).map((versus) => {
    const previous = trend[versus];
    const absolute = Math.abs(trend.value - previous);
    const ratio = previous === 0 ? (trend.value === 0 ? 0 : Infinity) : absolute / previous;
    return { previous, versus, absolute, ratio };
  });
  const worth = options.filter(
    (option) => option.absolute >= CHANGE_MIN_ABSOLUTE && option.ratio >= CHANGE_MIN_RATIO,
  );
  if (!worth.length) return null;
  const best = worth.sort((a, b) => b.ratio - a.ratio || b.absolute - a.absolute)[0]!;
  return { previous: best.previous, versus: best.versus, size: Math.min(best.ratio, 10) };
}

/**
 * What needs attention, in the order it matters: a system that is broken
 * (failing before only worrying), new errors, cancellations, a chat message
 * over its target. Who may not see money never gets a money reason.
 */
export function attentionItems(facts: DigestFacts, audience: DigestAudience): AttentionItem[] {
  const items: AttentionItem[] = [...facts.health]
    .sort((a, b) => Number(b.status === "bad") - Number(a.status === "bad"))
    .map((issue): AttentionItem => ({ kind: "health", issue }));
  const top = facts.errors.top[0];
  if (facts.errors.newGroups > 0 && top) items.push({ kind: "newErrors", count: facts.errors.newGroups, code: top.code });
  if (audience.money && facts.money.cancelled > 0) items.push({ kind: "cancelled", count: facts.money.cancelled });
  const chat = audience.money ? chatOverTarget(facts.ai.chat) : null;
  if (chat) items.push({ kind: "chatCost", ...chat });
  return items;
}

/**
 * The one sentence worth reading first, by fixed rules: the things that need
 * attention (counted), otherwise the largest change of the day (sign-ups,
 * active people, AI cost per active person), new reports, otherwise calm.
 */
export function attentionOf(facts: DigestFacts, audience: DigestAudience): Attention {
  const items = attentionItems(facts, audience);
  if (items.length) return { kind: "issues", items };
  const candidates: { attention: Attention; size: number }[] = [];
  const signups = biggest(facts.newUsers);
  if (signups) {
    candidates.push({
      attention: { kind: "signups", value: facts.newUsers.value, previous: signups.previous, versus: signups.versus },
      size: signups.size,
    });
  }
  const active = biggest(facts.activeUsers);
  if (active) {
    candidates.push({
      attention: { kind: "active", value: facts.activeUsers.value, previous: active.previous, versus: active.versus },
      size: active.size,
    });
  }
  const { perActiveUsd, perActiveDayBeforeUsd } = facts.ai;
  if (audience.money && perActiveUsd !== null && perActiveDayBeforeUsd !== null && perActiveDayBeforeUsd > 0) {
    const change = (perActiveUsd - perActiveDayBeforeUsd) / perActiveDayBeforeUsd;
    // Cents are noise: a sentence only from a cent more per person and a quarter more.
    if (Math.abs(perActiveUsd - perActiveDayBeforeUsd) >= 0.01 && Math.abs(change) >= CHANGE_MIN_RATIO) {
      candidates.push({
        attention: { kind: "aiCost", value: perActiveUsd, previous: perActiveDayBeforeUsd },
        size: Math.min(Math.abs(change), 10),
      });
    }
  }
  const best = candidates.sort((a, b) => b.size - a.size)[0];
  if (best) return best.attention;
  if (facts.feedback.reports > 0) return { kind: "reports", count: facts.feedback.reports };
  return { kind: "calm" };
}

/**
 * Whether the day has something to report, for "only when there is news":
 * new errors, a system not fine now, new reports or ideas, a cancelled
 * subscription (for who sees money). Sign-ups alone are not news, nor is a
 * backlog that was already there the day before.
 */
export function hasNews(facts: DigestFacts, audience: DigestAudience): boolean {
  return (
    facts.errors.newGroups > 0 ||
    facts.health.length > 0 ||
    facts.feedback.reports > 0 ||
    facts.feedback.ideas > 0 ||
    (audience.money && facts.money.cancelled > 0) ||
    (audience.money && chatOverTarget(facts.ai.chat) !== null)
  );
}

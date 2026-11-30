/**
 * What one chat message costs, for the administration (step 31.1): the
 * average and the costliest message, the share of the prompt read from the
 * cache and the costliest calls with what they were made of. Pure: the shape
 * and the numbers from the rows of admin_chat_message_costs() and
 * admin_ai_top_calls(); the reads are in server/chat-costs-data.ts.
 */
import { CHAT_ATTACHMENT_TARGET_USD, CHAT_MESSAGE_TARGET_USD } from "@/features/grady/chat-settings";
import { shiftDay } from "@/lib/analytics/metrics";
import type { IsoDate } from "@/lib/format";

export type ChatMessageCosts = {
  messages: number;
  withFiles: number;
  avgUsd: number | null;
  avgWithFilesUsd: number | null;
  maxUsd: number | null;
  maxUserId: string | null;
  maxAt: string | null;
  /** Prompt tokens read from the cache as a share of all prompt tokens (0–1), null without calls. */
  cacheShare: number | null;
};

export type TopCall = {
  id: string;
  at: string;
  userId: string;
  purpose: string;
  model: string;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  costUsd: number;
  hasFiles: boolean;
};

/** Read from the cache as a share of the whole prompt (input + cache read + cache write). */
export function cacheShareOf(tokens: { input: number; cacheRead: number; cacheWrite: number }): number | null {
  const prompt = tokens.input + tokens.cacheRead + tokens.cacheWrite;
  return prompt > 0 ? tokens.cacheRead / prompt : null;
}

type CostsRow = {
  messages: number | null;
  with_files: number | null;
  avg_usd: number | null;
  avg_with_files_usd: number | null;
  max_usd: number | null;
  max_user_id: string | null;
  max_at: string | null;
  input_tokens: number | null;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
};

const num = (value: number | string | null | undefined) =>
  value === null || value === undefined ? null : Number(value);

export function toChatMessageCosts(row: CostsRow | null | undefined): ChatMessageCosts {
  return {
    messages: Number(row?.messages ?? 0),
    withFiles: Number(row?.with_files ?? 0),
    avgUsd: num(row?.avg_usd),
    avgWithFilesUsd: num(row?.avg_with_files_usd),
    maxUsd: num(row?.max_usd),
    maxUserId: row?.max_user_id ?? null,
    maxAt: row?.max_at ?? null,
    cacheShare: cacheShareOf({
      input: Number(row?.input_tokens ?? 0),
      cacheRead: Number(row?.cache_read_tokens ?? 0),
      cacheWrite: Number(row?.cache_write_tokens ?? 0),
    }),
  };
}

/**
 * The average message over the target: an ordinary message should cost under
 * CHAT_MESSAGE_TARGET_USD. Messages with a file have their own target, so
 * the average of the others is compared: (all − files) / (count − files).
 */
export function averageWithoutFiles(costs: ChatMessageCosts): number | null {
  if (costs.avgUsd === null || costs.messages === 0) return null;
  const plain = costs.messages - costs.withFiles;
  if (plain <= 0) return null;
  const total = costs.avgUsd * costs.messages - (costs.avgWithFilesUsd ?? 0) * costs.withFiles;
  return Math.max(0, total / plain);
}

export function overTarget(costs: ChatMessageCosts): boolean {
  const plain = averageWithoutFiles(costs);
  const files = costs.withFiles > 0 ? costs.avgWithFilesUsd : null;
  return (
    (plain !== null && plain > CHAT_MESSAGE_TARGET_USD) ||
    (files !== null && files > CHAT_ATTACHMENT_TARGET_USD)
  );
}

/** The last seven days up to today (the "week" of the costliest calls). */
export function lastWeek(today: IsoDate): { from: IsoDate; to: IsoDate } {
  return { from: shiftDay(today, -6), to: today };
}

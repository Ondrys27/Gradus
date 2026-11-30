import "server-only";
import { METRICS_TIMEZONE } from "@/lib/analytics/metrics";
import type { IsoDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { toChatMessageCosts, type ChatMessageCosts, type TopCall } from "../chat-costs";

/**
 * The chat's message costs and the costliest calls (step 31.1), server only
 * after the admin gate (or the daily digest's cron). Without `userId` the
 * metric users of the range (internal accounts out unless included), with it
 * that one account.
 */
export async function loadChatMessageCosts(args: {
  from: IsoDate;
  to: IsoDate;
  userId?: string | null;
  includeInternal?: boolean;
}): Promise<ChatMessageCosts> {
  const { data, error } = await createAdminClient().rpc("admin_chat_message_costs", {
    _from: args.from,
    _to: args.to,
    _tz: METRICS_TIMEZONE,
    ...(args.userId ? { _user_id: args.userId } : {}),
    _include_internal: args.includeInternal ?? false,
  });
  if (error) throw error;
  return toChatMessageCosts(data?.[0]);
}

export async function loadTopCalls(args: {
  from: IsoDate;
  to: IsoDate;
  userId?: string | null;
  includeInternal?: boolean;
  limit?: number;
}): Promise<TopCall[]> {
  const { data, error } = await createAdminClient().rpc("admin_ai_top_calls", {
    _from: args.from,
    _to: args.to,
    _tz: METRICS_TIMEZONE,
    ...(args.userId ? { _user_id: args.userId } : {}),
    _limit: args.limit ?? 10,
    _include_internal: args.includeInternal ?? false,
  });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    at: row.created_at,
    userId: row.user_id,
    purpose: row.purpose,
    model: row.model,
    inputTokens: Number(row.input_tokens ?? 0),
    cacheReadTokens: Number(row.cache_read_tokens ?? 0),
    cacheWriteTokens: Number(row.cache_write_tokens ?? 0),
    outputTokens: Number(row.output_tokens ?? 0),
    costUsd: Number(row.cost_usd ?? 0),
    hasFiles: !!row.has_files,
  }));
}

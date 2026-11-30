import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIsoDate, zonedWallClockToInstant, type FormatSettings } from "@/lib/format";
import type { Database } from "@/types/database";
import { costUsd, type GradyFeature, type GradyModel, type TokenUsage } from "../models";
import type { AiCallUsage } from "../protocol";

type Client = SupabaseClient<Database>;

type PlanLimits = { aiCalls: number; fileUploads: number };

type PlanRow = { ai_calls_limit: number; file_uploads_limit: number; read_only: boolean };

/**
 * The monthly numbers from current_plan(), which already falls back to the
 * default plan without a subscription and gives 0 once a trial has ended.
 */
export function planLimits(row: PlanRow | null | undefined): PlanLimits {
  return { aiCalls: row?.ai_calls_limit ?? 0, fileUploads: row?.file_uploads_limit ?? 0 };
}

/** The plan's monthly numbers of an account (the own one or the active space's), read with the user's own client. */
async function loadLimits(supabase: Client, userId: string): Promise<PlanLimits> {
  const { data, error } = await supabase.rpc("current_plan", { _user_id: userId });
  if (error) throw error;
  const row = data?.[0];
  const limits = planLimits(row);
  if (limits.aiCalls === 0 && !row?.read_only)
    console.error("grady: no plan applies to user", userId);
  return limits;
}

/** Start of the user's calendar month as an instant. */
function monthStart(settings: FormatSettings, now: Date): string {
  const today = todayIsoDate(settings, now);
  return zonedWallClockToInstant(
    `${today.slice(0, 8)}01`,
    "00:00",
    settings.timeZone,
  ).toISOString();
}

/**
 * Answered AI calls this calendar month, the month counted in the user's zone.
 * Failed calls are logged but do not use up the plan. ai_usage is server-only,
 * so the admin client reads it, filtered by the user id from the session.
 * In a company the account works for (`spaceId`), the plan is the company's
 * (its owner pays) and the calls counted are this person's ones made there;
 * in the own space the own plan and the own calls made there.
 */
export async function loadAiUsage(
  supabase: Client,
  admin: Client,
  userId: string,
  settings: FormatSettings,
  now: Date = new Date(),
  spaceId: string | null = null,
): Promise<AiCallUsage> {
  const space = spaceId ?? userId;
  const [limits, used] = await Promise.all([
    loadLimits(supabase, space),
    admin.rpc("jarvis_space_calls", {
      _user_id: userId,
      _space_id: space,
      _since: monthStart(settings, now),
    }),
  ]);
  if (used.error) throw used.error;
  return { used: Number(used.data ?? 0), limit: limits.aiCalls };
}

/** Every accepted file is one of these analytics events. */
export const FILE_ATTACHED_EVENT = "jarvis_file_attached";

/**
 * Files attached to Grady this month and the plan's number. analytics_events
 * is server-only, read with the admin client filtered by the session's user id.
 */
export async function loadFileUsage(
  supabase: Client,
  admin: Client,
  userId: string,
  settings: FormatSettings,
  now: Date = new Date(),
  spaceId: string | null = null,
): Promise<{ used: number; limit: number }> {
  const [limits, used] = await Promise.all([
    // The plan of the space the files go to (a company's when working there).
    loadLimits(supabase, spaceId ?? userId),
    admin
      .from("analytics_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("event", FILE_ATTACHED_EVENT)
      .gte("created_at", monthStart(settings, now)),
  ]);
  if (used.error) throw used.error;
  return { used: used.count ?? 0, limit: limits.fileUploads };
}

export function limitReached(usage: AiCallUsage): boolean {
  return usage.used >= usage.limit;
}

export type AiUsageEntry = {
  userId: string;
  /** The space the call was made in; the account's own when not given. */
  spaceId?: string | null;
  conversationId: string | null;
  /** The user message a chat call answered (every round, the routing call, the summaries; 31.1). */
  messageId?: string | null;
  feature: GradyFeature;
  model: GradyModel;
  /**
   * The model the call would have run on when the chat's automatic choice or
   * economy mode picked another (or the automatic choice ran at all); null
   * when the setting decided. The administration counts the savings from it.
   */
  routedFrom?: GradyModel | null;
  tokens: TokenUsage;
  durationMs: number;
  error?: string | null;
  /** Through the Message Batches API: half the price (step 28.9). */
  batch?: boolean;
};

/** Postgres / PostgREST: a column the database does not have (yet). */
const UNKNOWN_COLUMN = new Set(["42703", "PGRST204"]);

/** Postgres: a foreign key points at a row that is gone. */
const MISSING_REFERENCE = "23503";

/**
 * One row per model call, written right when the call ends, failures included.
 * When the conversation was deleted meanwhile the row goes without it; when
 * the whole account was deleted meanwhile only the cost stays, in
 * ai_usage_retired, so Grady's monthly budget still counts the call.
 */
export async function logAiUsage(admin: Client, entry: AiUsageEntry): Promise<void> {
  const row = {
    user_id: entry.userId,
    space_id: entry.spaceId ?? entry.userId,
    conversation_id: entry.conversationId,
    ...(entry.messageId ? { message_id: entry.messageId } : {}),
    purpose: entry.feature,
    model: entry.model,
    routed_from: entry.routedFrom ?? null,
    input_tokens: entry.tokens.inputTokens,
    cache_read_tokens: entry.tokens.cacheReadTokens,
    cache_write_tokens: entry.tokens.cacheWriteTokens,
    output_tokens: entry.tokens.outputTokens,
    cost_usd: costUsd(entry.model, entry.tokens, { batch: entry.batch }),
    ...(entry.batch ? { batch: true } : {}),
    duration_ms: Math.round(entry.durationMs),
    success: !entry.error,
    error: entry.error ? entry.error.slice(0, 1000) : null,
  };
  let { error } = await admin.from("ai_usage").insert(row);
  // Before the 27.3 / 28.9 migrations a column is missing: the call still counts, without it.
  if (error && UNKNOWN_COLUMN.has(error.code ?? "")) {
    // An undefined value is left out of the request body.
    ({ error } = await admin
      .from("ai_usage")
      .insert({ ...row, routed_from: undefined, batch: undefined, message_id: undefined }));
  }
  if (error?.code === MISSING_REFERENCE && row.conversation_id) {
    ({ error } = await admin.from("ai_usage").insert({ ...row, conversation_id: null }));
  }
  if (error?.code === MISSING_REFERENCE) {
    ({ error } = await admin.from("ai_usage_retired").insert({
      usage_id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      cost_usd: row.cost_usd,
    }));
  }
  // A lost log line must not hide the answer from the user; it shows in the server log.
  if (error) console.error("ai_usage insert failed", error);
}

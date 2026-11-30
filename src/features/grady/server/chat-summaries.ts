import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import {
  ATTACHMENT_SUMMARY_INSTRUCTIONS,
  ATTACHMENT_SUMMARY_MAX,
  attachmentSummaryPrompt,
  cleanSummary,
  HISTORY_SUMMARY_INSTRUCTIONS,
  HISTORY_SUMMARY_MAX,
  historySummaryPrompt,
} from "../chat-summaries";
import type { StoredMessage } from "../history";
import { streamModel, type ModelCall } from "./model";

type Client = SupabaseClient<Database>;
type Call = Pick<ModelCall, "client" | "userId" | "log">;

/**
 * Summaries of the documents of one message (step 31.1), one cheap call
 * each, saved on the attachment row (server only). A failed call leaves the
 * row without a summary: later messages then send the document's beginning.
 */
export async function summarizeAttachments(
  call: Call & { admin: Client },
  files: { id: string; name: string; text: string }[],
): Promise<void> {
  for (const file of files) {
    if (!file.text.trim()) continue;
    const result = await streamModel({
      ...call,
      feature: "summary",
      instructions: ATTACHMENT_SUMMARY_INSTRUCTIONS,
      context: "",
      messages: [{ role: "user", content: attachmentSummaryPrompt(file.name, file.text) }],
    });
    const summary = result.ok ? cleanSummary(result.text, ATTACHMENT_SUMMARY_MAX) : null;
    if (!summary) continue;
    const { error } = await call.admin
      .from("attachments")
      .update({ summary })
      .eq("id", file.id)
      .eq("user_id", call.userId ?? "");
    if (error) console.error("grady attachment summary save failed", error.message);
  }
}

/**
 * The running summary of a conversation's older messages, written again from
 * the earlier summary and the messages it does not cover yet, then saved on
 * the conversation (server only; the guard refuses it from a client).
 */
export async function summarizeHistory(
  call: Call & { admin: Client },
  args: {
    conversationId: string;
    previous: string | null;
    rows: StoredMessage[];
    /** created_at of the newest message summarized. */
    until: string;
  },
): Promise<void> {
  if (!args.rows.length) return;
  const result = await streamModel({
    ...call,
    feature: "summary",
    instructions: HISTORY_SUMMARY_INSTRUCTIONS,
    context: "",
    messages: [{ role: "user", content: historySummaryPrompt(args.previous, args.rows) }],
  });
  const summary = result.ok ? cleanSummary(result.text, HISTORY_SUMMARY_MAX) : null;
  if (!summary) return;
  const { error } = await call.admin
    .from("jarvis_conversations")
    .update({ history_summary: summary, history_summary_until: args.until })
    .eq("id", args.conversationId)
    .eq("user_id", call.userId ?? "");
  if (error) console.error("grady history summary save failed", error.message);
}

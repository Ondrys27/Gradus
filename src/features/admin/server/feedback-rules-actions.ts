"use server";

import { revalidatePath } from "next/cache";
import { feedbackRulesSchema, type FeedbackRules } from "@/features/dashboard/feedback-gate";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_PATH } from "../access";
import { adminAccessFor } from "./guard";
import { fingerprint, requestInfo } from "./request-info";

/**
 * Administration → AI and Grady → Rules: when the app may ask someone for
 * their opinion (32.3, app_settings.feedback_rules): how old the account,
 * how many days with the app open, how many own records, the interval and
 * the first seconds after opening. The owner or a full admin with aal2; the
 * database checks the value (valid_feedback_rules) and audits the change.
 */
export async function saveFeedbackRules(
  input: FeedbackRules,
): Promise<{ ok: true } | { ok: false; error: "forbidden" | "invalid" | "failed" }> {
  const parsed = feedbackRulesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await adminAccessFor("editGradyRules"))) return { ok: false, error: "forbidden" };
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_app_setting", {
    _key: "feedback_rules",
    _value: parsed.data,
    _ip_hash: fingerprint("ip", ip),
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "forbidden" };
    if (error.code === "22023") return { ok: false, error: "invalid" };
    console.error("[admin] saving the feedback rules failed", error.message);
    return { ok: false, error: "failed" };
  }
  revalidatePath(`${ADMIN_PATH}/ai`);
  return { ok: true };
}

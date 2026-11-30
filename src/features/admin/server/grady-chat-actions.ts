"use server";

import { revalidatePath } from "next/cache";
import {
  gradyChatFormSchema,
  toStoredGradyChat,
  type GradyChatForm,
} from "@/features/grady/chat-settings";
import {
  allowedChoices,
  resolveGradyModels,
  toGradyModelsForm,
  toStoredGradyModels,
  type FeatureChoice,
} from "@/features/grady/model-settings";
import { clearGradyChatCache } from "@/features/grady/server/chat-settings";
import { clearGradyModelsCache } from "@/features/grady/server/model-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_PATH } from "../access";
import { adminAccessFor } from "./guard";
import { fingerprint, requestInfo } from "./request-info";

/**
 * The chat's settings changed from the administration (AI and Grady → Chat,
 * step 31.1). The admin session (the owner or a full admin, aal2) is checked
 * first; a limited admin only reads them. The database function checks it
 * once more from the signed token, checks the value's shape
 * (valid_grady_chat), saves it and writes who changed what from what to what
 * into admin_audit in one transaction. Other instances pick it up within 30 s.
 */

export type ChatActionResult =
  | { ok: true }
  | { ok: false; error: "invalid" | "forbidden" | "failed" };

async function saveSetting(key: "grady_chat" | "grady_models", value: unknown): Promise<ChatActionResult> {
  const { ip } = await requestInfo();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_app_setting", {
    _key: key,
    _value: value as never,
    _ip_hash: fingerprint("ip", ip),
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "forbidden" };
    if (error.code === "22023") return { ok: false, error: "invalid" };
    console.error(`[admin] saving ${key} failed`, error.message);
    return { ok: false, error: "failed" };
  }
  return { ok: true };
}

export async function saveGradyChat(input: GradyChatForm): Promise<ChatActionResult> {
  const parsed = gradyChatFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await adminAccessFor("editGradyChat"))) return { ok: false, error: "forbidden" };
  const result = await saveSetting("grady_chat", toStoredGradyChat(parsed.data));
  if (result.ok) {
    clearGradyChatCache();
    revalidatePath(`${ADMIN_PATH}/ai`);
  }
  return result;
}

/**
 * The chat's model (fixed or automatic) from the Chat tab: the same stored
 * 'grady_models' as AI and Grady → Models, only its chat entry changed, so
 * there is one place the model lives.
 */
export async function saveChatModel(choice: FeatureChoice): Promise<ChatActionResult> {
  if (!allowedChoices("chat").includes(choice)) return { ok: false, error: "invalid" };
  if (!(await adminAccessFor("editGradyChat"))) return { ok: false, error: "forbidden" };
  const { data, error } = await createAdminClient()
    .from("app_settings")
    .select("value")
    .eq("key", "grady_models")
    .maybeSingle();
  if (error) {
    console.error("[admin] reading grady_models failed", error.message);
    return { ok: false, error: "failed" };
  }
  const form = toGradyModelsForm(resolveGradyModels(data?.value ?? null).settings);
  const result = await saveSetting(
    "grady_models",
    toStoredGradyModels({ ...form, features: { ...form.features, chat: choice } }),
  );
  if (result.ok) {
    clearGradyModelsCache();
    revalidatePath(`${ADMIN_PATH}/ai`);
  }
  return result;
}

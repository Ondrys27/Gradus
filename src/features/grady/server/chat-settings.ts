import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { DEFAULT_GRADY_CHAT, resolveGradyChat, type GradyChatSettings } from "../chat-settings";
import { CAPS_TTL_MS } from "./caps";

type Client = SupabaseClient<Database>;

/** The same 30 seconds as the caps, the rules and the models: a change applies within a minute. */
export const CHAT_SETTINGS_TTL_MS = CAPS_TTL_MS;

let cache: { at: number; settings: GradyChatSettings } | null = null;
const reported = new Set<string>();

/** Forget what this instance read, after the administration saved a change. */
export function clearGradyChatCache() {
  cache = null;
  reported.clear();
}

/**
 * The chat's settings in force (step 31.1): the 'grady_chat' row, or the
 * defaults (files on, 20 pages, 15,000 characters, Haiku for messages with
 * a file, 0.05 USD a message, 0.50 USD a conversation a day). A failed read
 * keeps the defaults (logged), it never switches the chat off. Only the
 * server reads app_settings (admin client).
 */
export async function loadGradyChat(
  admin: Client,
  options: { now?: number; fresh?: boolean } = {},
): Promise<GradyChatSettings> {
  const now = options.now ?? Date.now();
  if (!options.fresh && cache && now - cache.at <= CHAT_SETTINGS_TTL_MS) return cache.settings;
  try {
    const { data, error } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "grady_chat")
      .maybeSingle();
    if (error) {
      console.error("grady chat settings read failed", error.message);
      return DEFAULT_GRADY_CHAT;
    }
    const { settings, problems } = resolveGradyChat(data?.value ?? null);
    for (const problem of problems) {
      if (reported.has(problem)) continue;
      reported.add(problem);
      console.error(`grady chat settings: ${problem}, the default applies`);
    }
    cache = { at: now, settings };
    return settings;
  } catch (failure) {
    console.error("grady chat settings read failed", failure);
    return DEFAULT_GRADY_CHAT;
  }
}

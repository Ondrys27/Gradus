import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { createAdminClient } from "./admin";

/**
 * The secret the server's own clients send next to x-gradus-via (K34), so
 * the database labels a step "through Grady" / "through Claude" only when it
 * really came through them: a browser can send the bare header, not the key.
 * Read once per process with the service role; a failure (the migration not
 * there yet) is retried after a minute and only loses the label meanwhile.
 */
export const VIA_KEY_HEADER = "x-gradus-via-key";

const RETRY_MS = 60_000;
let cached: string | null = null;
let failedAt = 0;

export async function serverViaKey(admin?: SupabaseClient<Database>): Promise<string | null> {
  if (cached) return cached;
  if (failedAt && Date.now() - failedAt < RETRY_MS) return null;
  try {
    const { data, error } = await (admin ?? createAdminClient()).rpc("server_via_key");
    if (error || typeof data !== "string" || !data) throw error ?? new Error("no via key");
    cached = data;
    return cached;
  } catch (error) {
    failedAt = Date.now();
    console.error("via key: reading failed", error instanceof Error ? error.message : error);
    return null;
  }
}

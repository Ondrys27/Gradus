import "server-only";
import { isE2eTestAccount } from "@/features/auth/e2e-account";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in person and their active company for the e-mail lookup
 * routes. The queue belongs to the company (the contacts' space); who may
 * add to it the database decides (contact_email_lookups_enqueue), who may
 * see it the row level security.
 */
export async function lookupContext() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const { data: workspaceId, error } = await supabase.rpc("current_workspace_id");
  if (error) throw error;
  if (!workspaceId) return null;
  const email = typeof data?.claims?.email === "string" ? data.claims.email : "";
  return {
    supabase,
    admin: createAdminClient(),
    userId,
    workspaceId,
    /**
     * The e2e tests' own local website (127.0.0.1) may be asked: only for
     * their accounts, only on a development server, never in production.
     */
    allowLoopback: process.env.NODE_ENV !== "production" && isE2eTestAccount(email),
  };
}

export type LookupContext = NonNullable<Awaited<ReturnType<typeof lookupContext>>>;

/** The owner always; a worker with contacts or cold calling (what the queue's RLS allows to read). */
export async function mayViewContacts(ctx: LookupContext): Promise<boolean> {
  if (ctx.workspaceId === ctx.userId) return true;
  const checks = await Promise.all(
    (["contacts", "cold_calling"] as const).map((section) =>
      ctx.supabase.rpc("has_section_access", {
        _owner: ctx.workspaceId,
        _section: section,
        _level: "view",
      }),
    ),
  );
  return checks.some((check) => check.data === true);
}

/** The progress of the company's running batches, read with the person's own rights. */
export async function loadProgress(ctx: LookupContext) {
  const { data, error } = await ctx.supabase
    .rpc("contact_email_lookup_progress", { _space: ctx.workspaceId })
    .single();
  if (error) throw error;
  return { total: data?.total ?? 0, done: data?.done ?? 0, found: data?.found ?? 0 };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { SNOOZE_DAYS } from "../health-issues";
import { logAdminAction } from "./audit";
import { adminAccess } from "./guard";

/**
 * Snooze (or un-snooze) a problem of System health (36.8): the daily summary
 * stops mentioning it for a while. Triage, like an error's status: the owner
 * and every administrator may. `days` 0 cancels the snooze.
 */

type Result = { ok: true } | { ok: false; error: "forbidden" | "invalid" | "failed" };

const ID = /^[A-Za-z0-9_:.\-]{1,120}$/;
const input = z.object({
  id: z.string().regex(ID),
  days: z.union([z.literal(0), ...SNOOZE_DAYS.map((days) => z.literal(days))]),
});

export async function snoozeHealthIssue(id: string, days: number): Promise<Result> {
  const parsed = input.safeParse({ id, days });
  if (!parsed.success) return { ok: false, error: "invalid" };
  const context = await adminAccess(true);
  if (!context) return { ok: false, error: "forbidden" };
  const snoozedUntil = parsed.data.days
    ? new Date(Date.now() + parsed.data.days * 86_400_000).toISOString()
    : null;
  const { error } = await createAdminClient()
    .from("admin_health_issues")
    .upsert({ id: parsed.data.id, snoozed_until: snoozedUntil }, { onConflict: "id" });
  if (error) {
    console.error("[admin] health issue snooze failed", error.message);
    return { ok: false, error: "failed" };
  }
  await logAdminAction(context, "update", "health.snooze", {
    issue: parsed.data.id,
    days: parsed.data.days,
  });
  revalidatePath("/admin/zdravi");
  return { ok: true };
}

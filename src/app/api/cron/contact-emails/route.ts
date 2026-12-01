import { processEmailLookups } from "@/features/contacts/emails/server/process";
import { runCron } from "@/lib/analytics/instrument";
import { track } from "@/lib/analytics/track";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
/** Rounds of six websites while a whole round still fits. */
export const maxDuration = 60;

/**
 * Daily: e-mail lookups nobody's open list finished (31.3), of every company,
 * oldest first, one host at a time and politely; what does not fit waits for
 * the next run or the next open list. Never loopback.
 */
export function GET(request: Request) {
  return runCron("contact_emails", request, async () => {
    const admin = createAdminClient();
    const summary = await processEmailLookups(admin, { space: null, budgetMs: 45_000 });
    if (summary.claimed > 0) {
      await track(
        "contact_emails_processed",
        {
          trigger: "cron",
          claimed: summary.claimed,
          found: summary.found,
          none: summary.none,
          failed: summary.failed,
          skipped: summary.skipped,
        },
        { userId: null, admin },
      );
    }
    return { processed: summary.claimed, body: { ...summary } };
  });
}

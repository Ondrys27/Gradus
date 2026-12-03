import { sendTaskDigests, sweepTaskFiles } from "@/features/task-collab/server/notify";
import { runCron } from "@/lib/analytics/instrument";
import { siteOrigin } from "@/lib/site-origin";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Daily (34.2): "due tomorrow" and "overdue" to whoever works on a task (the
 * bell), then one morning e-mail per person with everything of tasks that
 * waited (digest, or instant ones another step did not take along), and the
 * files of tasks no row lists any more.
 */
export function GET(request: Request) {
  return runCron("task_notifications", request, async () => {
    const admin = createAdminClient();
    const digest = await sendTaskDigests(admin, await siteOrigin());
    const sweep = await sweepTaskFiles(admin);
    return { processed: digest.sent, body: { ...digest, ...sweep } };
  });
}

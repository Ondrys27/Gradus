import { NextResponse } from "next/server";
import { runInBackground } from "@/features/errors/alerts/server/background";
import { dispatchTaskEmails } from "@/features/task-collab/server/notify";
import { siteOrigin } from "@/lib/site-origin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * After a step in the app (34.2): the e-mails of the task notifications the
 * signed-in account just caused, to the people who want them at once. The
 * account comes from the session; the body is ignored. Answers at once.
 */
export async function POST() {
  const { data } = await (await createClient()).auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const origin = await siteOrigin();
  runInBackground("task-emails", () => dispatchTaskEmails(createAdminClient(), userId, origin));
  return new NextResponse(null, { status: 204 });
}

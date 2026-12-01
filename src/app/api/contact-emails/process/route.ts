import { NextResponse } from "next/server";
import {
  loadProgress,
  lookupContext,
  mayViewContacts,
} from "@/features/contacts/emails/server/context";
import { processEmailLookups } from "@/features/contacts/emails/server/process";
import { instrumentRoute } from "@/lib/analytics/instrument";
import { track } from "@/lib/analytics/track";

export const runtime = "nodejs";
/** One round: a few websites at once, each politely within 25 s. */
export const maxDuration = 60;

/**
 * Works off a round of the active company's e-mail lookups while its contact
 * list (or Cold Calling) is open; the list calls again while some are left.
 * Only the jobs of that company, whoever of its people has the list open.
 */
export const POST = instrumentRoute("api.contactEmails.process", async () => {
  const ctx = await lookupContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await mayViewContacts(ctx))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const summary = await processEmailLookups(ctx.admin, {
    space: ctx.workspaceId,
    budgetMs: 0,
    allowLoopback: ctx.allowLoopback,
  });
  if (summary.claimed > 0) {
    await track(
      "contact_emails_processed",
      {
        trigger: "list",
        claimed: summary.claimed,
        found: summary.found,
        none: summary.none,
        failed: summary.failed,
        skipped: summary.skipped,
      },
      { userId: ctx.userId, ownerId: ctx.workspaceId, admin: ctx.admin },
    );
  }
  return NextResponse.json({ progress: await loadProgress(ctx), found: summary.found });
});

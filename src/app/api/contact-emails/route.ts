import { NextResponse } from "next/server";
import {
  loadProgress,
  lookupContext,
  mayViewContacts,
} from "@/features/contacts/emails/server/context";
import { lookupRequestSchema, type LookupRequestResult } from "@/features/contacts/emails/types";
import { instrumentRoute } from "@/lib/analytics/instrument";
import { track } from "@/lib/analytics/track";

export const runtime = "nodejs";

/** The progress of the active company's e-mail lookups (31.3). */
export const GET = instrumentRoute("api.contactEmails.get", async () => {
  const ctx = await lookupContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await mayViewContacts(ctx))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ progress: await loadProgress(ctx) });
});

/**
 * "Try to find the e-mail" for one contact or the chosen ones: adds them to
 * the queue of the active company. The database checks the rights, the
 * contacts (website, no e-mail, not queued yet) and the plan's monthly limit;
 * the list then works the queue off (POST /api/contact-emails/process).
 */
export const POST = instrumentRoute("api.contactEmails.post", async (request: Request) => {
  const ctx = await lookupContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = lookupRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const body: LookupRequestResult = { ok: false, code: "invalid" };
    return NextResponse.json(body, { status: 400 });
  }
  const { contactIds, origin } = parsed.data;
  const { data, error } = await ctx.supabase
    .rpc("contact_email_lookups_enqueue", {
      _space: ctx.workspaceId,
      _contact_ids: [...new Set(contactIds)],
      _origin: origin,
    })
    .single();
  if (error) {
    const message = error.message ?? "";
    const code = message.includes("read_only")
      ? "readOnly"
      : error.code === "42501" || message.includes("not_allowed")
        ? "forbidden"
        : "unknown";
    if (code === "unknown") console.error("contact-emails: enqueue failed", error.code);
    const body: LookupRequestResult = { ok: false, code };
    return NextResponse.json(body, {
      status: code === "forbidden" ? 403 : code === "readOnly" ? 409 : 500,
    });
  }
  const queued = data?.queued ?? 0;
  const limited = data?.limited ?? 0;
  await track(
    "contact_emails_requested",
    { origin, requested: contactIds.length, queued, limited },
    { userId: ctx.userId, ownerId: ctx.workspaceId, admin: ctx.admin },
  );
  const body: LookupRequestResult = {
    ok: true,
    queued,
    skipped: data?.skipped ?? 0,
    limited,
    progress: await loadProgress(ctx),
  };
  return NextResponse.json(body);
});

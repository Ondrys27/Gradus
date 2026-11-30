import { NextResponse } from "next/server";
import { fingerprint, requestInfo } from "@/features/admin/server/request-info";
import { uploadRequestSchema } from "@/features/feedback/attachments";
import { issueUploadSlot } from "@/features/feedback/server/attachments";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 2048;

/**
 * An upload link for one file of a report ("Report a problem" signed in, the
 * support page signed in or not). The file goes from the browser straight to
 * the private bucket, so a video never passes through this function; the
 * report checks the stored bytes when it claims the file. The sender is the
 * session's account, or the address fingerprint when signed out (hourly
 * limit either way).
 */
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "invalid" }, { status: 415 });
  }
  const text = await request.text().catch(() => "");
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "invalid" }, { status: 413 });
  }
  let payload: unknown = null;
  try {
    payload = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const parsed = uploadRequestSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  let userId: string | null = null;
  try {
    const { data } = await (await createClient()).auth.getClaims();
    userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  } catch {
    // No usable session: an anonymous sender.
  }
  const { ip } = await requestInfo();
  const result = await issueUploadSlot(
    createAdminClient(),
    userId ? { userId } : { userId: null, ipHash: fingerprint("ip", ip) },
    parsed.data,
  );
  if (result.ok) return NextResponse.json({ id: result.id, url: result.url });
  const status = result.error === "invalid" ? 400 : result.error === "limited" ? 429 : 500;
  return NextResponse.json(
    { error: result.error, problem: result.problem, maxBytes: result.maxBytes },
    { status },
  );
}

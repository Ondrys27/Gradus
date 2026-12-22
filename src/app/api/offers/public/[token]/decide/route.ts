import { NextResponse } from "next/server";
import { offerErrorCode } from "@/features/offers/errors";
import { offerDecisionSchema } from "@/features/offers/schemas";
import { decidePublicOffer } from "@/features/offers/server/public";
import { visitorHash } from "@/features/scheduler/server/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "cache-control": "no-store" };
const MAX_BODY_BYTES = 8 * 1024;
/** A person reads before deciding; an answer this soon after the page was drawn is a bot's. */
const MIN_READ_MS = 3000;

/**
 * The client accepts or declines the offer (once). Against bots: a field
 * people never see, a minimum time on the page, a limit per visitor and an
 * answer that can be given only once (a second one is refused, nothing changes).
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const text = await request.text().catch(() => "");
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ problem: "invalid" }, { status: 413, headers: HEADERS });
  }
  let payload: unknown = null;
  try {
    payload = JSON.parse(text);
  } catch {
    return NextResponse.json({ problem: "invalid" }, { status: 400, headers: HEADERS });
  }
  const parsed = offerDecisionSchema.safeParse(payload);
  if (!parsed.success || parsed.data.website?.trim()) {
    return NextResponse.json({ problem: "invalid" }, { status: 400, headers: HEADERS });
  }
  const age = Date.now() - parsed.data.renderedAt;
  if (age < MIN_READ_MS || age > 7 * 24 * 3600 * 1000) {
    return NextResponse.json({ problem: "tooFast" }, { status: 400, headers: HEADERS });
  }
  try {
    const offer = await decidePublicOffer(
      token,
      {
        accept: parsed.data.decision === "accept",
        selected: parsed.data.selected,
        name: parsed.data.name,
        message: parsed.data.message,
      },
      await visitorHash(request),
    );
    return NextResponse.json({ status: offer.status }, { headers: HEADERS });
  } catch (error) {
    const code = offerErrorCode(error);
    if (code === "unknown") console.error("offer decision failed", error instanceof Error ? error.name : "unknown");
    const status = code === "rateLimited" ? 429 : code === "offerNotFound" ? 404 : 409;
    return NextResponse.json({ problem: code }, { status, headers: HEADERS });
  }
}

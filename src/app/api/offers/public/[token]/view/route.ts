import { NextResponse } from "next/server";
import { offerErrorCode } from "@/features/offers/errors";
import { recordPublicView } from "@/features/offers/server/public";
import { visitorHash } from "@/features/scheduler/server/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "cache-control": "no-store" };

/**
 * The client's page tells it was opened (a script after the page is drawn,
 * so the link checkers of mail servers, which run none, never mark an offer
 * viewed). The first view tells the salesperson.
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const status = await recordPublicView(token, await visitorHash(request));
    return NextResponse.json({ status }, { headers: HEADERS });
  } catch (error) {
    const code = offerErrorCode(error);
    const status = code === "rateLimited" ? 429 : code === "offerNotFound" ? 404 : 400;
    if (code === "unknown") console.error("offer view failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ problem: code }, { status, headers: HEADERS });
  }
}

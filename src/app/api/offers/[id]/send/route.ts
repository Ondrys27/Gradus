import { NextResponse } from "next/server";
import { z } from "zod";
import { invoiceContext } from "@/features/invoices/server/context";
import { offerErrorCode } from "@/features/offers/errors";
import { offerEmailSchema } from "@/features/offers/schemas";
import { sendOfferEmail } from "@/features/offers/server/send";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;

/** "Send by e-mail" from the offer's editor (sendOfferEmail does the work). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "invalid" }, { status: 415 });
  }
  const text = await request.text().catch(() => "");
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "invalid" }, { status: 413 });
  }
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: "offerNotFound" }, { status: 404 });
  }
  let payload: unknown = null;
  try {
    payload = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const parsed = offerEmailSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  try {
    const ctx = await invoiceContext();
    if (!ctx) return NextResponse.json({ error: "forbidden" }, { status: 401 });
    const offer = await sendOfferEmail(ctx, { ...parsed.data, offerId: id, via: "editor" });
    return NextResponse.json({ ok: true, status: offer.status, number: offer.number });
  } catch (error) {
    const code = offerErrorCode(error);
    if (code === "unknown") console.error("offer send route failed", error);
    return NextResponse.json({ error: code }, { status: code === "forbidden" ? 403 : 400 });
  }
}

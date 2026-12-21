import { NextResponse } from "next/server";
import { z } from "zod";
import { invoiceContext } from "@/features/invoices/server/context";
import { offerErrorCode } from "@/features/offers/errors";
import { offerFileName } from "@/features/offers/server/render";
import { loadOffer, offerPdfFor } from "@/features/offers/server/send";
import { track } from "@/lib/analytics/track";

export const runtime = "nodejs";

/**
 * The PDF of an offer for whoever sees its deal (RLS decides), drawn on
 * request from the offer as it is stored: the same renderer as the invoices,
 * nothing kept in storage.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: "offerNotFound" }, { status: 404 });
  }
  try {
    const ctx = await invoiceContext();
    if (!ctx) return NextResponse.json({ error: "forbidden" }, { status: 401 });
    const offer = await loadOffer(ctx, id);
    const bytes = await offerPdfFor(ctx, offer);
    await track("offer_pdf_downloaded", { public: false });
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${offerFileName(offer)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const code = offerErrorCode(error);
    if (code === "unknown") console.error("offer pdf route failed", error);
    const status = code === "offerNotFound" ? 404 : code === "forbidden" ? 403 : 400;
    return NextResponse.json({ error: code }, { status });
  }
}

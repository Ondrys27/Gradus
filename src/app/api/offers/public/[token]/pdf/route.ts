import { NextResponse } from "next/server";
import { offerErrorCode } from "@/features/offers/errors";
import { loadPublicOffer, takePublicPdf } from "@/features/offers/server/public";
import { offerFileName, renderOffer } from "@/features/offers/server/render";
import { visitorHash } from "@/features/scheduler/server/visitor";
import { track } from "@/lib/analytics/track";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The client downloads the offer they were sent, as it is stored (their choice of optional items included). */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const page = await loadPublicOffer(token);
    if (!page) return NextResponse.json({ problem: "offerNotFound" }, { status: 404 });
    await takePublicPdf(await visitorHash(request));
    const bytes = await renderOffer(page.offer, page.settings);
    await track(
      "offer_pdf_downloaded",
      { public: true },
      { userId: page.offer.created_by, ownerId: page.offer.user_id },
    );
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${offerFileName(page.offer)}"`,
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    const code = offerErrorCode(error);
    if (code === "unknown") console.error("offer public pdf failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ problem: code }, { status: code === "rateLimited" ? 429 : 400 });
  }
}

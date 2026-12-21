import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { instantToZonedParts } from "@/lib/format";
import { publicOfferPage } from "@/features/offers/public/page-data";
import { PublicOfferView, type PublicOfferData } from "@/features/offers/public/public-offer-view";

type Props = { params: Promise<{ token: string }> };

/** The link carries the secret: never indexed, never sent on as a referrer. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const page = await publicOfferPage(token);
  const t = await getTranslations({ locale: page?.offer.locale ?? "cs", namespace: "offers.public" });
  const company = page?.offer.snapshot.supplier?.name;
  return {
    title: company ? t("metaTitleOf", { company }) : t("metaTitle"),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/**
 * /n/<token>: the client sees the offer they were sent, ticks the optional
 * items, downloads the PDF and accepts or declines it (36.4). Only what the
 * document prints leaves the server; no ids of the company's records.
 */
export default async function PublicOfferPage({ params }: Props) {
  const { token } = await params;
  const page = await publicOfferPage(token);
  if (!page) notFound();
  const { offer } = page;
  const data: PublicOfferData = {
    number: offer.number,
    version: offer.version,
    title: offer.title,
    createdOn: instantToZonedParts(new Date(offer.sent_at ?? offer.created_at), page.settings.timeZone).date,
    validUntil: offer.valid_until,
    currency: offer.currency,
    locale: offer.locale,
    customer: offer.customer,
    items: offer.items.map((line) => (line.kind === "item" ? { ...line, source: null } : line)),
    vatMode: offer.vat_mode,
    discount:
      offer.discount_kind && offer.discount_value !== null
        ? { type: offer.discount_kind, value: offer.discount_value }
        : null,
    snapshot: offer.snapshot,
    status: offer.status,
    superseded: Boolean(page.supersededBy),
    decidedAt: offer.decided_at,
    decisionName: offer.decision_name,
  };
  return (
    <PublicOfferView
      token={token}
      offer={data}
      settings={page.settings}
      today={page.today}
      renderedAt={Date.now()}
    />
  );
}

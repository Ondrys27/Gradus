import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OfferEditorPage } from "@/features/offers/offer-editor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("offers");
  return { title: t("pageTitle") };
}

/** One offer of a deal (36.4): reached from the deal, its card and Finance → Offers; no menu item. */
export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OfferEditorPage id={id} />;
}

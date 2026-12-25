import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OfferSettingsPage } from "@/features/offers/offer-settings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("offers.settings");
  return { title: t("title") };
}

/** Settings → Work → Offers (36.4): the look of the offers with a live preview. */
export default function Page() {
  return <OfferSettingsPage />;
}

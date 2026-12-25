import type { ReactNode } from "react";
import { OfferRoot } from "@/features/offers/public/offer-root";
import { publicOfferPage } from "@/features/offers/public/page-data";

export { rootViewport as viewport } from "@/components/root-document";
export const dynamic = "force-dynamic";

/** Root of the client's page of one offer: the language the offer was written in. */
export default async function PublicOfferLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const page = await publicOfferPage(token);
  return <OfferRoot locale={page?.offer.locale ?? "cs"}>{children}</OfferRoot>;
}

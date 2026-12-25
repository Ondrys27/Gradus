"use client";

import { useTranslations } from "next-intl";
import { StatusPill } from "@/components/ui/status-pill";
import { offerStatusTone } from "./logic";
import type { OfferDisplayStatus } from "./types";

/** The status of an offer as a person sees it (expired and superseded worked out). */
export function OfferStatusPill({ status, className }: { status: OfferDisplayStatus; className?: string }) {
  const t = useTranslations("offers.status");
  return (
    <StatusPill tone={offerStatusTone(status)} className={className} data-testid="offer-status">
      {t(status)}
    </StatusPill>
  );
}

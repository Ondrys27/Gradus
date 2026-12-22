"use client";

import { FileSignatureIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { StatusPill } from "@/components/ui/status-pill";
import { todayIsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { offerDisplayStatus, offerStatusTone } from "./logic";
import { useOfferBadges } from "./queries";

/** The status of a deal's latest offer, small, on its card in the pipeline (36.4). */
export function OfferBadge({ dealId }: { dealId: string }) {
  const t = useTranslations("offers");
  const settings = useFormatSettings();
  const badges = useOfferBadges();
  const badge = badges.data?.get(dealId);
  if (!badge) return null;
  const status = offerDisplayStatus(
    { status: badge.status, valid_until: badge.validUntil, superseded_by: badge.superseded ? "superseded" : null },
    todayIsoDate(settings),
  );
  return (
    <StatusPill
      tone={offerStatusTone(status)}
      className="h-5 self-start px-2 text-[11px]"
      data-testid="deal-card-offer"
      title={t("badgeTitle", { status: t(`status.${status}`) })}
    >
      <FileSignatureIcon aria-hidden />
      {t(`status.${status}`)}
    </StatusPill>
  );
}

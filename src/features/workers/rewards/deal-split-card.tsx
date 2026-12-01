"use client";

import { useMemo } from "react";
import { PieChartIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useWorkspace } from "@/features/account/workspace-queries";
import { formatPrice } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { useCompanyTree } from "../company/queries";
import { dealSplit } from "./deal-split";
import { useDealRewards } from "./queries";

/**
 * "Who gets what of this deal" (32.3) in the deal's detail: the rewards of
 * the people on it, the owner's own share when the owner has a plan, and
 * what stays with the company. Only the owner of the space sees it (the only
 * one who reads every reward of the deal); nothing while the deal pays none.
 */
export function DealRewardSplit({
  dealId,
  value,
  currency,
}: {
  dealId: string;
  value: number | null;
  currency: string;
}) {
  const t = useTranslations("workers.rewardPlan.dealSplit");
  const settings = useFormatSettings();
  const workspace = useWorkspace();
  const isOwner = workspace.role === "owner" && !workspace.preview;
  const entries = useDealRewards(dealId, isOwner);
  const people = useCompanyTree();
  const names = useMemo(
    () => new Map((people.data ?? []).map((person) => [person.id, person.name])),
    [people.data],
  );
  const split = useMemo(
    () => (entries.data ? dealSplit(entries.data, { value, currency }) : null),
    [entries.data, value, currency],
  );
  if (!isOwner || !split) return null;
  const nameOf = (person: string) =>
    person === workspace.id ? t("you") : (names.get(person) ?? t("former"));
  const money = (amount: number, inCurrency = split.currency) => formatPrice(amount, inCurrency, settings);

  return (
    <section
      data-testid="deal-reward-split"
      className="mt-5 flex flex-col gap-2 rounded-card border border-line bg-surface/60 p-4"
      aria-label={t("title")}
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <PieChartIcon aria-hidden className="size-4 text-gold" />
        {t("title")}
      </h3>
      <ul className="flex flex-col gap-1 text-sm">
        {split.shares.map((share) => (
          <li key={share.person} className="flex items-baseline justify-between gap-3" data-testid="deal-reward-share">
            <span className={cn("truncate", share.person === workspace.id ? "font-medium text-ink" : "text-ink-soft")}>
              {nameOf(share.person)}
              {share.planned && <span className="ml-1.5 text-xs text-ink-muted">{t("planned")}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-ink">{money(share.amount)}</span>
          </li>
        ))}
        {split.other.map((share) => (
          <li key={`${share.person}:${share.currency}`} className="flex items-baseline justify-between gap-3">
            <span className="truncate text-ink-soft">{nameOf(share.person)}</span>
            <span className="shrink-0 tabular-nums text-ink">{money(share.amount, share.currency)}</span>
          </li>
        ))}
        <li
          className="mt-1 flex items-baseline justify-between gap-3 border-t border-line pt-2"
          data-testid="deal-reward-rest"
        >
          <span className="text-ink-soft">{t("company")}</span>
          <span className={cn("shrink-0 font-semibold tabular-nums", split.rest < 0 ? "text-pink" : "text-green")}>
            {money(split.rest)}
          </span>
        </li>
      </ul>
      {split.other.length > 0 && <p className="text-xs text-ink-muted">{t("otherCurrency")}</p>}
    </section>
  );
}

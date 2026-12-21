"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSignatureIcon, PartyPopperIcon, ReceiptTextIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { invoicePath } from "@/features/invoices/types";
import type { Deal, Stage } from "@/features/pipeline/types";
import type { DealPatch } from "@/features/pipeline/schemas";
import { track } from "@/lib/analytics/client";
import { formatDate, formatNumber, todayIsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { offerErrorCode } from "./errors";
import { offerDisplayStatus, offerNumberLabel } from "./logic";
import { OfferStatusPill } from "./offer-status-pill";
import { useCreateInvoiceFromOffer, useCreateOffer, useDealOffers } from "./queries";
import { offerPath, type OfferListRow } from "./types";

/**
 * The deal's offers (36.4): "Create offer" and the list with statuses. When
 * the client accepted one, the deal offers itself to be marked won (never on
 * its own: the move goes through the stage change as always, with its
 * rewards), its value can take the offer's amount in one click, and the
 * invoice can be made from the offer.
 */
export function DealOffers({
  deal,
  stages,
  onRequestMove,
  onSave,
}: {
  deal: Deal;
  stages: Stage[];
  onRequestMove: (deal: Deal, stage: Stage) => void;
  onSave: (change: DealPatch) => void;
}) {
  const t = useTranslations("offers.deal");
  const tFailure = useTranslations("offers.errors");
  const router = useRouter();
  const uiLocale = useLocale();
  const settings = useFormatSettings();
  const today = todayIsoDate(settings);
  const workspace = useWorkspace();
  const canEdit = useCan("pipeline", "update") && !workspace.readOnly;
  const canMove = useCan("pipeline", "change_stage") && !workspace.readOnly;
  const canAmount = useCan("pipeline", "change_amount") && !workspace.readOnly;
  const seeAmounts = useCan("pipeline", "see_amounts");
  const canInvoice = useCan("invoices", "issue") && !workspace.readOnly;
  const offers = useDealOffers(deal.id);
  const create = useCreateOffer();
  const invoice = useCreateInvoiceFromOffer();
  const money = (value: number, currency: string) =>
    formatNumber(value, { style: "currency", currency, decimals: 2 }, settings);

  // The newest accepted offer, while the deal is not won yet, asks the question.
  const accepted = (offers.data ?? []).find((offer) => offer.status === "accepted") ?? null;
  const wonStage = stages.find((stage) => stage.is_won) ?? null;
  const askWin = accepted && !deal.won_at && wonStage && canMove && deal.stage_id !== wonStage.id;
  const valueDiffers =
    accepted && (Number(deal.value ?? NaN) !== accepted.subtotal || deal.currency !== accepted.currency);

  return (
    <section className="flex flex-col gap-3" aria-labelledby={`deal-offers-${deal.id}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 id={`deal-offers-${deal.id}`} className="micro-label">
          {t("title")}
        </h3>
        {canEdit && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={create.isPending}
            data-testid="deal-create-offer"
            onClick={() =>
              create.mutate(
                { dealId: deal.id, locale: uiLocale === "en" ? "en" : "cs", from: "deal" },
                { onSuccess: (offer) => router.push(offerPath(offer.id)) },
              )
            }
          >
            <FileSignatureIcon aria-hidden />
            {t("create")}
          </Button>
        )}
      </div>
      {create.isError && <FormAlert>{tFailure(offerErrorCode(create.error))}</FormAlert>}

      {accepted && (askWin || (canAmount && valueDiffers) || canInvoice) && (
        <div className="flex flex-col gap-2 rounded-2xl border border-green/40 bg-green/10 p-3" data-testid="deal-offer-accepted">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <PartyPopperIcon aria-hidden className="size-4 text-green" />
            {t("acceptedTitle", { number: offerNumberLabel(accepted, t("draft")) })}
          </p>
          {askWin && <p className="text-sm text-ink-soft">{t("askWin")}</p>}
          <div className="flex flex-wrap gap-2">
            {askWin && wonStage && (
              <Button type="button" size="sm" onClick={() => onRequestMove(deal, wonStage)} data-testid="deal-offer-win">
                {t("markWon")}
              </Button>
            )}
            {canAmount && valueDiffers && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="deal-offer-value"
                onClick={() => {
                  onSave({ value: accepted.subtotal, currency: accepted.currency });
                  track("offer_value_applied", {});
                }}
              >
                {t("applyValue", { amount: money(accepted.subtotal, accepted.currency) })}
              </Button>
            )}
            {canInvoice && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={invoice.isPending}
                onClick={() =>
                  invoice.mutate(accepted.id, { onSuccess: (id) => router.push(invoicePath(id)) })
                }
              >
                <ReceiptTextIcon aria-hidden />
                {t("toInvoice")}
              </Button>
            )}
          </div>
          {invoice.isError && <FormAlert>{tFailure(offerErrorCode(invoice.error))}</FormAlert>}
        </div>
      )}

      {offers.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : offers.data && offers.data.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line" data-testid="deal-offers-list">
          {offers.data.map((offer) => (
            <OfferRowLink
              key={offer.id}
              offer={offer}
              status={offerDisplayStatus(offer, today)}
              amount={seeAmounts ? money(offer.total, offer.currency) : null}
              date={formatDate(new Date(offer.sent_at ?? offer.created_at), settings)}
              draftLabel={t("draft")}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{t("empty")}</p>
      )}
    </section>
  );
}

function OfferRowLink({
  offer,
  status,
  amount,
  date,
  draftLabel,
}: {
  offer: OfferListRow;
  status: ReturnType<typeof offerDisplayStatus>;
  amount: string | null;
  date: string;
  draftLabel: string;
}) {
  return (
    <li>
      <Link
        href={offerPath(offer.id)}
        className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm outline-none hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium text-ink">{offerNumberLabel(offer, draftLabel)}</span>
          <span className="truncate text-xs text-ink-muted">{date}</span>
        </span>
        {amount && <span className="shrink-0 text-ink-soft tabular-nums">{amount}</span>}
        <OfferStatusPill status={status} />
      </Link>
    </li>
  );
}

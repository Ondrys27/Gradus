"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { useHoldHeight } from "@/components/ui/keep-height";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan } from "@/features/account/workspace-queries";
import { pageCount } from "@/features/finance/finance-logic";
import { Pager } from "@/features/finance/pager";
import { SimpleSelect } from "@/features/invoices/simple-select";
import { formatCalendarDate, formatCurrency, formatDate, todayIsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { offerDisplayStatus, offerNumberLabel } from "./logic";
import { OfferStatusPill } from "./offer-status-pill";
import { OFFER_PAGE_SIZE, useOfferList } from "./queries";
import { OFFER_FILTERS, offerPath, type OfferFilter, type OfferListRow } from "./types";

/**
 * Finance → Offers (36.4): every offer of the space next to the invoices,
 * newest activity first, with a filter of the status; paged in the database.
 * Offers are made from deals, so this tab has no button of its own.
 */
export function OffersList() {
  const t = useTranslations("offers.list");
  const settings = useFormatSettings();
  const today = todayIsoDate(settings);
  const [filter, setFilter] = useState<OfferFilter>("all");
  const [page, setPage] = useState(0);
  const query = useOfferList({ filter, page, today });
  useHoldHeight(!query.data);
  const filters = OFFER_FILTERS.map((value) => ({ value, label: t(`filter.${value}`) }));

  return (
    <div className="flex flex-col gap-4" data-testid="offers-list">
      <div className="sm:max-w-xs">
        <SimpleSelect
          id="offer-filter"
          aria-label={t("filterLabel")}
          value={filter}
          options={filters}
          onChange={(value) => {
            setFilter(value as OfferFilter);
            setPage(0);
          }}
        />
      </div>
      {query.isError ? (
        <FormAlert>{t("loadFailed")}</FormAlert>
      ) : !query.data ? (
        <div className="flex flex-col gap-2" aria-hidden>
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ) : query.data.rows.length === 0 ? (
        <EmptyState
          title={filter === "all" ? t("emptyTitle") : t("noneFound")}
          description={filter === "all" ? t("emptyDescription") : t("noneFoundHint")}
        />
      ) : (
        <>
          <div role="table" aria-label={t("label")} className="flex flex-col">
            <div
              role="row"
              className="hidden grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_7rem_9rem_8rem] gap-3 border-b border-line px-3 pb-2 text-xs font-medium text-ink-muted md:grid"
            >
              <span role="columnheader">{t("column.number")}</span>
              <span role="columnheader">{t("column.customer")}</span>
              <span role="columnheader">{t("column.deal")}</span>
              <span role="columnheader">{t("column.validUntil")}</span>
              <span role="columnheader" className="text-right">
                {t("column.total")}
              </span>
              <span role="columnheader" className="text-right">
                {t("column.status")}
              </span>
            </div>
            <div role="rowgroup" data-stagger="" className="flex flex-col gap-2 md:gap-0">
              {query.data.rows.map((offer) => (
                <OfferListItem key={offer.id} offer={offer} today={today} />
              ))}
            </div>
          </div>
          <Pager page={page} pages={pageCount(query.data.total, OFFER_PAGE_SIZE)} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function OfferListItem({ offer, today }: { offer: OfferListRow & { deal_title: string | null }; today: string }) {
  const t = useTranslations("offers.list");
  const settings = useFormatSettings();
  const seeAmounts = useCan("pipeline", "see_amounts");
  const number = offerNumberLabel(offer, t("draftNumber"));
  return (
    <Link
      role="row"
      href={offerPath(offer.id)}
      aria-label={t("open", { number })}
      className={cn(
        "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 rounded-2xl border border-line bg-surface p-3 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
        "md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_7rem_9rem_8rem] md:items-center md:rounded-none md:border-0 md:border-b md:bg-transparent md:px-3 md:py-2.5",
      )}
    >
      <span role="cell" className="text-sm font-semibold text-ink tabular-nums">
        {number}
      </span>
      <span role="cell" className="order-3 col-span-2 truncate text-sm text-ink-soft md:order-none md:col-span-1">
        {offer.customer.name ?? t("noCustomer")}
      </span>
      <span role="cell" className="order-4 col-span-2 truncate text-xs text-ink-muted md:order-none md:col-span-1 md:text-sm">
        {offer.deal_title ?? "—"}
      </span>
      <span role="cell" className="hidden text-sm text-ink-soft tabular-nums md:block">
        {offer.valid_until ? formatCalendarDate(offer.valid_until, settings) : formatDate(new Date(offer.created_at), settings)}
      </span>
      <span role="cell" className="order-2 text-right text-sm font-semibold whitespace-nowrap text-ink tabular-nums md:order-none">
        {seeAmounts ? formatCurrency(offer.total, offer.currency, settings, 2) : ""}
      </span>
      <span role="cell" className="order-5 flex justify-end md:order-none">
        <OfferStatusPill status={offerDisplayStatus(offer, today)} />
      </span>
    </Link>
  );
}

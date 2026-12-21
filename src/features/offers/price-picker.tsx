"use client";

import { useMemo, useState } from "react";
import { ArrowLeftIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { matchesItem } from "@/features/price-lists/logic";
import { usePriceItems, usePriceLists } from "@/features/price-lists/queries";
import type { PriceItem, PriceList } from "@/features/price-lists/types";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The offer's currency; a list in another one is offered only while the offer is empty. */
  currency: string;
  /** The offer has no items yet: a list in another currency switches the offer to it. */
  empty: boolean;
  onPick: (items: PriceItem[], list: PriceList) => void;
};

/**
 * "Add from a price list": first the list, then its items with a search,
 * several at once. The items are copied into the offer; a later change of a
 * price in the list never reaches it.
 */
export function PricePicker({ open, onOpenChange, currency, empty, onPick }: Props) {
  const t = useTranslations("offers.picker");
  const [listId, setListId] = useState<string | null>(null);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setListId(null);
  };
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={close}
      title={t("title")}
      closeLabel={t("close")}
      className="w-[min(100vw-32px,40rem)]"
    >
      {open &&
        (listId ? (
          <ItemStep
            listId={listId}
            onBack={() => setListId(null)}
            onPick={(items, list) => {
              onPick(items, list);
              close(false);
            }}
          />
        ) : (
          <ListStep currency={currency} empty={empty} onPick={setListId} />
        ))}
    </ResponsiveDialog>
  );
}

function ListStep({
  currency,
  empty,
  onPick,
}: {
  currency: string;
  empty: boolean;
  onPick: (id: string) => void;
}) {
  const t = useTranslations("offers.picker");
  const lists = usePriceLists();
  if (lists.isPending) return <Skeleton className="h-40 w-full" />;
  if (lists.isError) return <p className="text-sm text-pink">{t("loadFailed")}</p>;
  const active = lists.data.filter((list) => list.archived_at === null);
  if (!active.length) {
    return (
      <p className="text-sm text-ink-soft" data-testid="offer-picker-empty">
        {t("noLists")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2" data-testid="offer-picker-lists">
      <p className="text-sm text-ink-soft">{t("chooseList")}</p>
      {active.map((list) => {
        const other = list.currency !== currency;
        const blocked = other && !empty;
        return (
          <button
            key={list.id}
            type="button"
            disabled={blocked}
            onClick={() => onPick(list.id)}
            className={cn(
              "flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-4 text-left text-sm outline-none hover:border-line-strong hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-ring/50",
              blocked && "cursor-not-allowed opacity-50 hover:border-line hover:bg-transparent",
            )}
          >
            <span className="min-w-0 truncate font-medium text-ink">{list.name}</span>
            <span className="shrink-0 text-xs text-ink-muted">
              {blocked ? t("otherCurrency", { currency: list.currency }) : list.currency}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ItemStep({
  listId,
  onBack,
  onPick,
}: {
  listId: string;
  onBack: () => void;
  onPick: (items: PriceItem[], list: PriceList) => void;
}) {
  const t = useTranslations("offers.picker");
  const settings = useFormatSettings();
  const lists = usePriceLists();
  const items = usePriceItems(listId);
  const [term, setTerm] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const list = lists.data?.find((item) => item.id === listId) ?? null;
  const shown = useMemo(
    () => (items.data ?? []).filter((item) => item.archived_at === null && matchesItem(item, term)),
    [items.data, term],
  );

  function toggle(id: string, on: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label={t("back")} title={t("back")}>
          <ArrowLeftIcon aria-hidden />
        </Button>
        <span className="min-w-0 truncate text-sm font-semibold text-ink">{list?.name}</span>
      </div>
      <div className="relative">
        <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
        <Input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="pl-9"
          autoFocus
        />
      </div>
      {items.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-muted">{term ? t("noMatch") : t("noItems")}</p>
      ) : (
        <ul className="flex max-h-[45dvh] flex-col overflow-y-auto" data-testid="offer-picker-items">
          {shown.map((item) => (
            <li key={item.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-surface-hover">
                <Checkbox checked={chosen.has(item.id)} onCheckedChange={(on) => toggle(item.id, on === true)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-ink">
                    {item.code && <span className="mr-1.5 text-ink-muted">{item.code}</span>}
                    {item.name}
                  </span>
                  {item.description && <span className="truncate text-xs text-ink-muted">{item.description}</span>}
                </span>
                <span className="shrink-0 text-sm text-ink-soft tabular-nums">
                  {formatNumber(
                    Number(item.unit_price),
                    { style: "currency", currency: list?.currency ?? settings.currency, decimals: 2 },
                    settings,
                  )}
                  <span className="text-ink-muted"> / {item.unit}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end">
        <Button
          type="button"
          disabled={!chosen.size || !list}
          data-testid="offer-picker-add"
          onClick={() => {
            if (!list) return;
            // In the order of the list, as the person sees it.
            onPick(
              (items.data ?? []).filter((item) => chosen.has(item.id)),
              list,
            );
          }}
        >
          {t("add", { count: chosen.size })}
        </Button>
      </div>
    </div>
  );
}

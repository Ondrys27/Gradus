"use client";

import { useState } from "react";
import { ArchiveIcon, ListChecksIcon, PlusIcon, TagsIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { CurrencyPicker } from "@/components/ui/currency-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useUserSettings } from "@/features/account/queries";
import { useCan } from "@/features/account/workspace-queries";
import { useInvoiceProfile } from "@/features/invoices/queries";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { PriceListEditor } from "./price-list-editor";
import { useCreatePriceList, useItemCounts, usePriceLists } from "./queries";
import { sampleItems, type SampleTexts } from "./sample";
import { LIMITS, type PriceList } from "./types";

type Props = {
  /** "all" = the overview, an id = that list in the editor. */
  target: string;
  onTarget: (next: string) => void;
};

/** The inside of the Price lists window: the lists of the company, or one of them in the editor. */
export function PriceListsView({ target, onTarget }: Props) {
  const t = useTranslations("priceLists");
  const lists = usePriceLists();
  const counts = useItemCounts();
  const canEdit = useCan("price_lists", "update");
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);

  if (lists.isPending) return <Skeleton className="h-48 w-full" />;
  if (lists.isError) return <FormAlert>{t("errors.loadFailed")}</FormAlert>;

  const all = lists.data;
  const open = target === "all" ? null : all.find((list) => list.id === target);
  if (open) return <PriceListEditor key={open.id} list={open} lists={all} onBack={() => onTarget("all")} />;

  const active = all.filter((list) => list.archived_at === null);
  const archived = all.length - active.length;
  const shown = showArchived ? all : active;

  if (all.length === 0) {
    return (
      <>
        <EmptyState
          icon={<TagsIcon aria-hidden />}
          title={t("empty.title")}
          description={t("empty.description")}
          action={
            canEdit ? (
              <Button type="button" onClick={() => setCreating(true)}>
                <PlusIcon aria-hidden data-icon="inline-start" />
                {t("empty.create")}
              </Button>
            ) : undefined
          }
          secondary={canEdit ? <SampleButton lists={all} onCreated={onTarget} /> : undefined}
        />
        <CreateDialog open={creating} onOpenChange={setCreating} lists={all} onCreated={onTarget} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">{t("overview.description")}</p>
        <div className="flex items-center gap-3">
          {archived > 0 && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
              <Switch checked={showArchived} onCheckedChange={setShowArchived} aria-label={t("archived.showLists")} />
              {t("archived.showLists")} ({archived})
            </label>
          )}
          {canEdit && (
            <Button type="button" onClick={() => setCreating(true)}>
              <PlusIcon aria-hidden data-icon="inline-start" />
              {t("overview.new")}
            </Button>
          )}
        </div>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((list) => (
          <li key={list.id}>
            <button
              type="button"
              onClick={() => onTarget(list.id)}
              className={cn(
                "flex min-h-24 w-full cursor-pointer flex-col items-start gap-1 rounded-2xl border border-line bg-surface p-4 text-left outline-none transition-colors hover:border-violet/50 focus-visible:ring-3 focus-visible:ring-violet/40",
                list.archived_at && "opacity-60",
              )}
            >
              <span className="flex w-full items-center gap-2">
                <span className="truncate text-base font-semibold text-ink">{list.name}</span>
                {list.archived_at && <ArchiveIcon aria-label={t("list.archivedBadge")} className="size-4 shrink-0 text-ink-muted" />}
              </span>
              <span className="text-sm text-ink-muted">
                {list.currency} · {t("list.count", { count: counts.data?.[list.id] ?? 0 })}
              </span>
              {list.note && <span className="line-clamp-2 text-sm text-ink-soft">{list.note}</span>}
            </button>
          </li>
        ))}
      </ul>
      <CreateDialog open={creating} onOpenChange={setCreating} lists={all} onCreated={onTarget} />
    </div>
  );
}

/** The sample list, a few real-looking rows in the company's currency; it can be deleted like any other. */
function SampleButton({ lists, onCreated }: { lists: readonly PriceList[]; onCreated: (id: string) => void }) {
  const t = useTranslations("priceLists");
  const user = useUserSettings();
  const profile = useInvoiceProfile();
  const create = useCreatePriceList();
  const [failed, setFailed] = useState(false);
  const texts = t.raw("sample") as SampleTexts;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={create.isPending}
        onClick={() =>
          create.mutate(
            {
              name: texts.name,
              currency: user.currency,
              via: "sample",
              lists,
              items: sampleItems(texts, profile.data?.vat_payer ? 21 : null),
            },
            { onSuccess: ({ list }) => onCreated(list.id), onError: () => setFailed(true) },
          )
        }
      >
        <ListChecksIcon aria-hidden data-icon="inline-start" />
        {t("empty.sample")}
      </Button>
      {failed && <FormAlert>{t("errors.saveFailed")}</FormAlert>}
    </>
  );
}

function CreateDialog({
  open,
  onOpenChange,
  lists,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lists: readonly PriceList[];
  onCreated: (id: string) => void;
}) {
  const t = useTranslations("priceLists");
  const settings = useFormatSettings();
  const user = useUserSettings();
  const create = useCreatePriceList();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(user.currency);
  const [error, setError] = useState<string | null>(null);

  function submit() {
    const clean = name.trim();
    if (!clean) return setError(t("create.nameRequired"));
    if (lists.length >= LIMITS.lists) return setError(t("errors.tooMany", { max: formatNumber(LIMITS.lists, {}, settings) }));
    create.mutate(
      { name: clean, currency, via: "editor", lists },
      {
        onSuccess: ({ list }) => {
          setName("");
          setError(null);
          onOpenChange(false);
          onCreated(list.id);
        },
        onError: () => setError(t("errors.saveFailed")),
      },
    );
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={t("create.title")} closeLabel={t("close")}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <FormField id="price-list-name" label={t("list.name")} error={error}>
          <Input
            id="price-list-name"
            autoFocus
            value={name}
            maxLength={LIMITS.listName}
            placeholder={t("create.placeholder")}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        <FormField id="price-list-new-currency" label={t("list.currency")}>
          <CurrencyPicker
            id="price-list-new-currency"
            value={currency}
            country={user.country_code}
            onChange={setCurrency}
          />
        </FormField>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {t("create.submit")}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

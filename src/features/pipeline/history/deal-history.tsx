"use client";

import { useState, type Ref } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCan, useWorkspaceId } from "@/features/account/workspace-queries";
import { cn } from "@/lib/utils";
import { DealActivityTimeline } from "../deal-activity-timeline";
import type { Deal } from "../types";
import { DealEntryComposer } from "./composer";
import { HISTORY_FILTERS, type HistoryFilter } from "./entries";
import { useSaveDealEntry } from "./use-save-entry";

/**
 * The History of a deal (33.1): the field "Zapiš, co se stalo…" always on top
 * for who may update the deal, then the timeline with its filter (All · Only
 * entries · Only changes) and a search through it.
 */
export function DealHistory({
  deal,
  headingId,
  inputRef,
}: {
  deal: Deal;
  headingId: string;
  inputRef?: Ref<HTMLTextAreaElement>;
}) {
  const t = useTranslations("pipeline.history");
  const tDetail = useTranslations("pipeline.detail");
  const canWrite = useCan("pipeline", "update");
  const spaceId = useWorkspaceId();
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const save = useSaveDealEntry(deal.id, "detail");

  return (
    <section
      aria-labelledby={headingId}
      data-tutorial="deal-history"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="micro-label mr-auto">
          {tDetail("history")}
        </h3>
        <div
          role="group"
          aria-label={t("filterLabel")}
          data-tutorial="deal-history-filter"
          className="flex rounded-full border border-line p-0.5"
        >
          {HISTORY_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                "min-h-11 cursor-pointer rounded-full px-2.5 text-xs outline-none transition-colors focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-7",
                filter === value
                  ? "bg-surface-hover font-medium text-ink"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {t(`filter.${value}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setSearching((value) => !value);
            setQuery("");
          }}
          aria-pressed={searching}
          aria-label={t("search")}
          title={t("search")}
          data-tutorial="deal-history-search"
          className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-8"
        >
          {searching ? (
            <XIcon aria-hidden className="size-4" />
          ) : (
            <SearchIcon aria-hidden className="size-4" />
          )}
        </button>
      </div>

      {searching && (
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query) {
              event.stopPropagation();
              setQuery("");
            }
          }}
          placeholder={t("searchPlaceholder")}
          aria-label={t("search")}
          className="field h-11 mouse:h-9"
        />
      )}

      {canWrite && (
        <DealEntryComposer
          dealId={deal.id}
          spaceId={spaceId}
          inputRef={inputRef}
          onSubmit={save.submit}
          data-tutorial="deal-history-entry"
        />
      )}
      {save.error && (
        <p role="alert" className="text-xs text-pink">
          {save.error}
        </p>
      )}

      <DealActivityTimeline deal={deal} filter={filter} query={query} canWrite={canWrite} />
    </section>
  );
}

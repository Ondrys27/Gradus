"use client";

import { useMemo, useState } from "react";
import { CheckIcon, SquareKanbanIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { normalizeText } from "@/features/search/search-logic";
import { cn } from "@/lib/utils";
import type { CreateDealEntryInput } from "./actions";
import { DealEntryComposer } from "./composer";
import { useSaveDealEntry } from "./use-save-entry";

export type EntryDealChoice = { id: string; title: string; open: boolean };

/**
 * The quick entry from anywhere (33.1): a small window with only the field.
 * With one deal it writes there at once; with several (a contact on more
 * deals, "Zápis k obchodu" from the dashboard or ⌘K) the deal is picked
 * first, open ones on top, by typing its name. After Enter the window says
 * it is written and stays ready for the next entry.
 */
export function DealEntryDialog({
  open,
  onOpenChange,
  choices,
  dealId: fixedDeal = null,
  contactId = null,
  from,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The deals to pick from; one is taken at once. */
  choices: EntryDealChoice[];
  /** The deal chosen beforehand (a card of the board). */
  dealId?: string | null;
  contactId?: string | null;
  from: CreateDealEntryInput["from"];
}) {
  const t = useTranslations("pipeline.history");
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("dialogTitle")}
      closeLabel={t("close")}
      className="w-[min(100vw-32px,520px)]"
    >
      {open && (
        <EntryDialogBody
          choices={choices}
          fixedDeal={fixedDeal}
          contactId={contactId}
          from={from}
          onDone={() => onOpenChange(false)}
        />
      )}
    </ResponsiveDialog>
  );
}

function EntryDialogBody({
  choices,
  fixedDeal,
  contactId,
  from,
  onDone,
}: {
  choices: EntryDealChoice[];
  fixedDeal: string | null;
  contactId: string | null;
  from: CreateDealEntryInput["from"];
  onDone: () => void;
}) {
  const t = useTranslations("pipeline.history");
  const spaceId = useWorkspaceId();
  const [picked, setPicked] = useState<string | null>(
    fixedDeal ?? (choices.length === 1 ? choices[0]!.id : null),
  );
  const [term, setTerm] = useState("");
  const [saved, setSaved] = useState(0);

  const list = useMemo(() => {
    const query = normalizeText(term.trim());
    return choices
      .filter((choice) => !query || normalizeText(choice.title).includes(query))
      .sort((a, b) => Number(b.open) - Number(a.open))
      .slice(0, 8);
  }, [choices, term]);
  const deal = choices.find((choice) => choice.id === picked) ?? null;

  if (!picked) {
    return (
      <div className="flex flex-col gap-3">
        <input
          type="search"
          autoFocus
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && list[0]) {
              event.preventDefault();
              setPicked(list[0].id);
            }
          }}
          placeholder={t("pickDeal")}
          aria-label={t("pickDeal")}
          data-testid="deal-entry-pick"
          className="field h-11"
        />
        {list.length === 0 ? (
          <p className="text-sm text-ink-muted">{t("noDeals")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {list.map((choice) => (
              <li key={choice.id}>
                <button
                  type="button"
                  onClick={() => setPicked(choice.id)}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl px-3 text-left text-sm text-ink-soft outline-none hover:bg-surface-hover hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40"
                >
                  <SquareKanbanIcon aria-hidden className="size-4 shrink-0 text-violet" />
                  <span className="min-w-0 flex-1 truncate">{choice.title}</span>
                  {!choice.open && (
                    <span className="text-xs text-ink-muted">{t("closedDeal")}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {deal && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <SquareKanbanIcon aria-hidden className="size-4 shrink-0 text-violet" />
          <span className="min-w-0 flex-1 truncate font-medium text-ink">{deal.title}</span>
          {!fixedDeal && choices.length > 1 && (
            <button
              type="button"
              onClick={() => setPicked(null)}
              className="min-h-11 cursor-pointer text-xs text-violet outline-none hover:underline focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-0"
            >
              {t("otherDeal")}
            </button>
          )}
        </p>
      )}
      <EntryField
        key={picked}
        dealId={picked}
        spaceId={spaceId}
        contactId={contactId}
        from={from}
        onSaved={() => setSaved((value) => value + 1)}
      />
      {saved > 0 && (
        <p
          role="status"
          className="flex items-center gap-1.5 text-xs text-green"
          data-testid="deal-entry-saved"
        >
          <CheckIcon aria-hidden className="size-3.5" />
          {t("saved")}
          <button
            type="button"
            onClick={onDone}
            className={cn(
              "ml-auto min-h-11 cursor-pointer rounded-full px-3 text-xs font-medium text-ink-soft outline-none hover:bg-surface-hover hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-7",
            )}
          >
            {t("done")}
          </button>
        </p>
      )}
    </div>
  );
}

/** The field of one deal, saving through the same path as the deal's own history. */
export function EntryField({
  dealId,
  spaceId,
  contactId = null,
  from,
  onSaved,
  compact,
  autoFocus = true,
}: {
  dealId: string;
  spaceId: string;
  contactId?: string | null;
  from: CreateDealEntryInput["from"];
  onSaved?: () => void;
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const save = useSaveDealEntry(dealId, from, contactId);
  return (
    <div className="flex flex-col gap-1.5">
      <DealEntryComposer
        dealId={dealId}
        spaceId={spaceId}
        autoFocus={autoFocus}
        compact={compact}
        onSubmit={async (payload) => {
          const ok = await save.submit(payload);
          if (ok) onSaved?.();
          return ok;
        }}
      />
      {save.error && (
        <p role="alert" className="text-xs text-pink">
          {save.error}
        </p>
      )}
    </div>
  );
}

"use client";

import type { KeyboardEvent } from "react";
import { useDraggable } from "@dnd-kit/core";
import { Menu } from "@base-ui/react/menu";
import {
  CalendarIcon,
  EllipsisIcon,
  FileSignatureIcon,
  NotebookPenIcon,
  RotateCcwIcon,
  SquareArrowOutUpRightIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { AvatarGroup } from "@/components/ui/avatar-group";
import { StatusPill } from "@/components/ui/status-pill";
import { useCan } from "@/features/account/workspace-queries";
import { formatCalendarDate, formatCurrency } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { warm } from "@/components/layout/prefetch/prefetch-store";
import { DemoBadge } from "@/features/tutorial/demo-badge";
import { OfferBadge } from "@/features/offers/offer-badge";
import { useCreateOffer } from "@/features/offers/queries";
import { offerPath } from "@/features/offers/types";
import { contactLabel, dealCardContacts } from "./board-logic";
import { dealAssigneeIds } from "./assignees";
import { DealPeople } from "./deal-people";
import { useAssignees } from "@/features/crm-tasks/queries";
import { useDealEntryOpener } from "./history/entry-opener";
import { isTypingTarget } from "./history/shortcut";
import type { Deal } from "./types";

type BodyProps = {
  deal: Deal;
  relaunchable: boolean;
  /** Cards of a lost stage are dimmed. */
  muted: boolean;
  /** Room in the corner for the card's ⋯ menu. */
  menuRoom?: boolean;
  className?: string;
};

/**
 * What a card shows: title and amount on the first line; under them the
 * people in charge (circles, left) with the date, and the client's contacts
 * (squares, right) with the primary one's name. Also drawn inside the drag
 * overlay. Nothing touches the title or the amount: a long title wraps.
 */
export function DealCardBody({ deal, relaunchable, muted, menuRoom, className }: BodyProps) {
  const t = useTranslations("pipeline.card");
  const settings = useFormatSettings();
  const seeAmounts = useCan("pipeline", "see_amounts");
  const contacts = dealCardContacts(deal);
  const contact = contacts[0] ? contactLabel(contacts[0].contact) : "";
  // Who works on it, once the space has more than one person.
  const team = (useAssignees().data?.length ?? 0) > 1;
  const people = dealAssigneeIds(deal);
  const contactNames = contacts.map((item) => contactLabel(item.contact)).join(", ");

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3 text-left transition-colors",
        muted && "opacity-60",
        className,
      )}
    >
      <div className={cn("flex items-start justify-between gap-2", menuRoom && "pr-10 mouse:pr-7")}>
        <span className="min-w-0 text-sm font-semibold break-words text-ink">
          {deal.title}
          <DemoBadge show={deal.is_demo} className="ml-1.5 align-middle" />
        </span>
        {seeAmounts && deal.value !== null && (
          <span className="shrink-0 text-sm font-semibold text-ink-soft tabular-nums">
            {formatCurrency(Number(deal.value), deal.currency, settings)}
          </span>
        )}
      </div>
      {/* Tight cards let the client's contacts drop to their own line, still at the right: nothing truncates to nonsense. */}
      <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-ink-muted">
        {team && people.length > 0 && <DealPeople ids={people} />}
        {deal.expected_close_date && (
          <span className="inline-flex shrink-0 items-center gap-1">
            <CalendarIcon aria-hidden className="size-3.5" />
            {formatCalendarDate(deal.expected_close_date, settings)}
          </span>
        )}
        <span className="ml-auto flex min-w-0 items-center gap-1.5">
          {contacts.length > 0 ? (
            <>
              <span className="min-w-0 truncate">{contact}</span>
              <AvatarGroup
                people={contacts.map((item) => ({
                  id: item.id,
                  name: contactLabel(item.contact),
                  hint: item.primary ? t("primaryContact") : item.note,
                }))}
                size="xs"
                shape="square"
                label={t("contacts", { names: contactNames })}
                title={t("contactsTitle")}
                testId="deal-card-contacts"
              />
            </>
          ) : (
            <span className="truncate">{t("noContact")}</span>
          )}
        </span>
      </div>
      <OfferBadge dealId={deal.id} />
      {relaunchable && (
        <StatusPill tone="gold" className="self-start">
          <RotateCcwIcon aria-hidden />
          {t("relaunch")}
        </StatusPill>
      )}
    </div>
  );
}

type CardProps = BodyProps & {
  /** Off on phones and while editing stages: a card is then only opened. */
  draggable: boolean;
  onOpen: (deal: Deal) => void;
};

export function DealCard({ deal, relaunchable, muted, draggable, onOpen }: CardProps) {
  const t = useTranslations("pipeline.card");
  const openEntry = useDealEntryOpener();
  // Writing into the history needs the right to update the deal (read-only: none).
  const canWrite = useCan("pipeline", "update");
  const writeEntry = openEntry && canWrite ? () => openEntry(deal.id) : null;
  const router = useRouter();
  const uiLocale = useLocale();
  const createOffer = useCreateOffer();
  // "Create offer" from the card (36.4): a draft of this deal, then its editor.
  const newOffer = canWrite
    ? () =>
        createOffer.mutate(
          { dealId: deal.id, locale: uiLocale === "en" ? "en" : "cs", from: "card" },
          { onSuccess: (offer) => router.push(offerPath(offer.id)) },
        )
    : null;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: deal.id,
    disabled: !draggable,
    data: { type: "deal", deal },
  });

  // Space belongs to the keyboard drag; Enter opens the deal; N writes into its history.
  function handleKeyDown(event: KeyboardEvent) {
    listeners?.onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === "Enter") onOpen(deal);
    else if (
      writeEntry &&
      event.key.toLowerCase() === "n" &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !isTypingTarget(event.target)
    ) {
      event.preventDefault();
      writeEntry();
    }
  }

  // Pointing at a card reads its detail ahead, so opening it shows everything at once (35.1).
  const warmDetail = () => warm({ kind: "deal", id: deal.id });
  return (
    <div className="relative" onMouseEnter={warmDetail} onFocus={warmDetail} onTouchStart={warmDetail}>
      <div
        ref={setNodeRef}
        {...attributes}
        // Only dragging may be off; the card always opens the deal.
        aria-disabled={undefined}
        {...listeners}
        onKeyDown={handleKeyDown}
        onClick={() => onOpen(deal)}
        data-tutorial="deal-card"
        aria-label={t("open", { title: deal.title })}
        aria-keyshortcuts={writeEntry ? "N" : undefined}
        className={cn(
          "cursor-pointer rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-violet/40",
          draggable && "mouse:cursor-grab",
          isDragging && "opacity-30",
        )}
      >
        <DealCardBody
          deal={deal}
          relaunchable={relaunchable}
          muted={muted}
          menuRoom={Boolean(writeEntry)}
          className="hover:border-line-strong"
        />
      </div>
      {writeEntry && !isDragging && (
        <Menu.Root>
          <Menu.Trigger
            aria-label={t("more", { title: deal.title })}
            title={t("more", { title: deal.title })}
            data-tutorial="deal-card-more"
            // In the card's corner on purpose: the card keeps room for it (menuRoom).
            data-mobile-ok="overlap"
            className="absolute top-0 right-0 grid size-11 cursor-pointer place-items-center rounded-xl text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 aria-expanded:text-ink mouse:top-1.5 mouse:right-1.5 mouse:size-7"
          >
            <EllipsisIcon aria-hidden className="size-4" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner sideOffset={4} align="end" className="z-popover">
              <Menu.Popup className="min-w-52 rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none">
                <Menu.Item
                  onClick={writeEntry}
                  data-tutorial="deal-card-entry"
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm text-ink-soft outline-none data-highlighted:bg-surface-hover data-highlighted:text-ink mouse:min-h-9"
                >
                  <NotebookPenIcon aria-hidden className="size-4" />
                  <span className="flex-1">{t("writeEntry")}</span>
                  <kbd className="rounded border border-line px-1 text-[10px] text-ink-muted">
                    N
                  </kbd>
                </Menu.Item>
                {newOffer && (
                  <Menu.Item
                    onClick={newOffer}
                    disabled={createOffer.isPending}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm text-ink-soft outline-none data-highlighted:bg-surface-hover data-highlighted:text-ink mouse:min-h-9"
                  >
                    <FileSignatureIcon aria-hidden className="size-4" />
                    {t("createOffer")}
                  </Menu.Item>
                )}
                <Menu.Item
                  onClick={() => onOpen(deal)}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm text-ink-soft outline-none data-highlighted:bg-surface-hover data-highlighted:text-ink mouse:min-h-9"
                >
                  <SquareArrowOutUpRightIcon aria-hidden className="size-4" />
                  {t("openDeal")}
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
    </div>
  );
}

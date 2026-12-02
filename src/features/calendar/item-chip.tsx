"use client";

import {
  CalendarRangeIcon,
  FlagIcon,
  HandshakeIcon,
  ListChecksIcon,
  SquareCheckBigIcon,
} from "lucide-react";
import { toneFill, type Tone } from "@/components/ui/tone";
import { formatTime } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import type { CalendarItem } from "./types";

/** Static class maps so Tailwind can see every class name. */
export const blockTone: Record<Tone, string> = {
  neutral: "border-line-strong bg-surface-hover text-ink",
  violet: "border-violet/60 bg-violet/25 text-ink",
  teal: "border-teal/60 bg-teal/20 text-ink",
  gold: "border-gold/60 bg-gold/20 text-ink",
  green: "border-green/60 bg-green/20 text-ink",
  pink: "border-pink/60 bg-pink/20 text-ink",
};

/** Mirrored items are outlined, not filled, so they never pass for the user's own events. */
export const mirrorTone: Record<Tone, string> = {
  neutral: "border-dashed border-line-strong text-ink-soft",
  violet: "border-dashed border-violet/60 text-violet",
  teal: "border-dashed border-teal/60 text-teal",
  gold: "border-dashed border-gold/60 text-gold",
  green: "border-dashed border-green/60 text-green",
  pink: "border-dashed border-pink/60 text-pink",
};

/** Sales tasks: outlined like mirrors, on a light wash so they read as something to do. */
export const taskTone: Record<Tone, string> = {
  neutral: "border-dashed border-line-strong bg-surface-hover/40 text-ink",
  violet: "border-dashed border-violet/60 bg-violet/10 text-ink",
  teal: "border-dashed border-teal/60 bg-teal/10 text-ink",
  gold: "border-dashed border-gold/60 bg-gold/10 text-ink",
  green: "border-dashed border-green/60 bg-green/10 text-ink",
  pink: "border-dashed border-pink/60 bg-pink/10 text-ink",
};

/** Busy times of subscribed calendars: grey, hatched, plainly not the user's own events. */
export const busyClass =
  "border-dashed border-line-strong bg-[repeating-linear-gradient(135deg,var(--color-surface-hover)_0_6px,transparent_6px_12px)] text-ink-muted";

/** Someone's busy time read through a share (30.3): hatched in their colour. */
export const personBusyTone: Record<Tone, string> = {
  neutral: busyClass,
  violet:
    "border-dashed border-violet/60 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--color-violet)_18%,transparent)_0_6px,transparent_6px_12px)] text-ink-soft",
  teal: "border-dashed border-teal/60 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--color-teal)_16%,transparent)_0_6px,transparent_6px_12px)] text-ink-soft",
  gold: "border-dashed border-gold/60 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--color-gold)_16%,transparent)_0_6px,transparent_6px_12px)] text-ink-soft",
  green:
    "border-dashed border-green/60 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--color-green)_16%,transparent)_0_6px,transparent_6px_12px)] text-ink-soft",
  pink: "border-dashed border-pink/60 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--color-pink)_16%,transparent)_0_6px,transparent_6px_12px)] text-ink-soft",
};

/** The initials of whose calendar an item is in (30.3). */
export function PersonBadge({ item, className }: { item: CalendarItem; className?: string }) {
  if (!item.person) return null;
  return (
    <span
      title={item.person.name}
      className={cn(
        "grid h-4 min-w-4 shrink-0 place-items-center rounded-full px-0.5 text-[9px] leading-none font-bold text-canvas",
        toneFill[item.tone],
        className,
      )}
    >
      {item.person.initials}
    </span>
  );
}

export function itemClass(item: CalendarItem): string {
  if (item.type === "busy") return item.person ? personBusyTone[item.tone] : busyClass;
  if (item.type === "mirror") return mirrorTone[item.tone];
  if (item.type === "task") return taskTone[item.tone];
  return blockTone[item.tone];
}

export function MirrorIcon({ item, className }: { item: CalendarItem; className?: string }) {
  if (item.type === "event") return null;
  const Icon =
    item.type === "task"
      ? SquareCheckBigIcon
      : item.type === "busy"
        ? CalendarRangeIcon
        : item.mirror.source === "task"
          ? ListChecksIcon
          : item.mirror.source === "milestone"
            ? FlagIcon
            : HandshakeIcon;
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", className)} />;
}

type Props = {
  item: CalendarItem;
  onOpen: (item: CalendarItem) => void;
  /** Show the start time before the title (timed events). */
  showTime?: boolean;
  className?: string;
};

/** A one-line bar for an item: month cells and the all-day row. */
export function ItemChip({ item, onOpen, showTime, className }: Props) {
  const settings = useFormatSettings();
  const time =
    showTime && item.type !== "mirror" && !item.allDay
      ? formatTime(new Date(item.startMs), settings)
      : null;
  return (
    <button
      type="button"
      data-tutorial="calendar-item"
      // One line in a day's cell: a long title is cut short on purpose, the
      // whole of it is a tap away (31.2).
      data-mobile-ok="cut"
      onClick={(event) => {
        event.stopPropagation();
        onOpen(item);
      }}
      className={cn(
        "flex h-6 w-full min-w-0 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-left text-xs leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        itemClass(item),
        className,
      )}
    >
      {item.person ? <PersonBadge item={item} /> : <MirrorIcon item={item} />}
      {time && <span className="shrink-0 tabular-nums opacity-80">{time}</span>}
      <span className="truncate font-medium">{item.title}</span>
    </button>
  );
}

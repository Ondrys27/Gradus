"use client";

import { CalendarDaysIcon, ChevronRightIcon, ListChecksIcon, MilestoneIcon, UserRoundIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSpaceLabel } from "@/components/layout/space-switcher";
import { contactName } from "@/features/contacts/types";
import { isOverdue } from "@/features/crm-tasks/logic";
import { itemTiming } from "@/features/crm-tasks/timing";
import type { ListItem } from "@/features/crm-tasks/types";
import { formatCalendarDate, formatDate, formatDateTime, formatTime } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { useSession } from "../queries";
import { eventPath, taskItemPath, type SpaceEvent, type SpaceTask } from "./logic";
import { openInSpace } from "./queries";
import { SpaceChip } from "./space-chip";

const rowClass =
  "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface/70 px-3 py-2.5 text-left outline-none transition-colors duration-(--motion-fast) hover:border-line-strong hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-ring/50";

function useSpaceName() {
  const { spaces } = useSession();
  const label = useSpaceLabel();
  return (spaceId: string) => label(spaces.find((space) => space.spaceId === spaceId) ?? null);
}

/** What a task belongs to: its deal or contact, its milestone, or "from the lead". */
function useOrigin() {
  const tOrigin = useTranslations("crmTasks.origin");
  return (item: ListItem): string => {
    if (item.kind === "milestone") return tOrigin("milestone", { title: item.task.milestoneTitle });
    if (item.kind === "owner") return tOrigin("owner");
    if (item.task.deal) return item.task.deal.title;
    if (item.task.contact) return contactName(item.task.contact);
    return tOrigin("crm");
  };
}

const KIND_ICON = { crm: ListChecksIcon, milestone: MilestoneIcon, owner: UserRoundIcon } as const;

/** One task of some company; a click switches into the company and opens the task there. */
export function SpaceTaskRow({ row, now }: { row: SpaceTask; now: Date }) {
  const t = useTranslations("spaces.all");
  const settings = useFormatSettings();
  const spaceName = useSpaceName();
  const origin = useOrigin();
  const { item } = row;
  const overdue = isOverdue(itemTiming(item), now, settings);
  const due =
    item.kind === "crm"
      ? formatDateTime(new Date(item.task.due_at), settings)
      : item.task.due_date
        ? formatCalendarDate(item.task.due_date, settings)
        : null;
  const Icon = KIND_ICON[item.kind];
  return (
    <li>
      <button
        type="button"
        className={rowClass}
        data-testid="all-spaces-task"
        aria-label={t("openIn", { title: item.task.title, space: spaceName(row.space) })}
        onClick={() => openInSpace(row.space, taskItemPath(item))}
      >
        <Icon aria-hidden className="size-4 shrink-0 text-ink-muted" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-medium text-ink">{item.task.title}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
            <SpaceChip spaceId={row.space} />
            {due && <span className={cn("tabular-nums", overdue && "font-semibold text-pink")}>{due}</span>}
            <span className="min-w-0 truncate">{origin(item)}</span>
          </span>
        </span>
        <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-ink-muted" />
      </button>
    </li>
  );
}

/** One event of some company; a click switches into the company and opens it on its day. */
export function SpaceEventRow({ row, withDate = false }: { row: SpaceEvent; withDate?: boolean }) {
  const t = useTranslations("spaces.all");
  const tCalendar = useTranslations("calendar");
  const settings = useFormatSettings();
  const spaceName = useSpaceName();
  const { event } = row;
  const time = event.all_day
    ? tCalendar("allDayShort")
    : event.ends_at
      ? `${formatTime(new Date(event.starts_at), settings)} – ${formatTime(new Date(event.ends_at), settings)}`
      : formatTime(new Date(event.starts_at), settings);
  const when = withDate ? `${formatDate(new Date(event.starts_at), settings)} · ${time}` : time;
  return (
    <li>
      <button
        type="button"
        className={rowClass}
        data-testid="all-spaces-event"
        aria-label={t("openIn", { title: event.title, space: spaceName(row.space) })}
        onClick={() => openInSpace(row.space, eventPath(event, settings.timeZone))}
      >
        <CalendarDaysIcon aria-hidden className="size-4 shrink-0 text-teal" />
        <span className={cn("shrink-0 text-xs text-ink-soft tabular-nums", withDate ? "w-32" : "w-24")}>{when}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-medium text-ink">{event.title}</span>
          <SpaceChip spaceId={row.space} />
        </span>
        <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-ink-muted" />
      </button>
    </li>
  );
}

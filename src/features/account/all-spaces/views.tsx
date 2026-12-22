"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, ListChecksIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { GlowCard } from "@/components/ui/glow-card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useSpaceLabel } from "@/components/layout/space-switcher";
import { addDaysIso, shiftCursor, viewDays } from "@/features/calendar/calendar-logic";
import { dueDayOf, type TaskGroup } from "@/features/crm-tasks/logic";
import { itemTiming } from "@/features/crm-tasks/timing";
import { useMinuteClock } from "@/features/crm-tasks/use-task-dialogs";
import {
  formatCalendarDate,
  formatList,
  formatNumber,
  formatWeekdayLong,
  isoDateToLocal,
  todayIsoDate,
  type IsoDate,
} from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { useSession } from "../queries";
import {
  eventsByDay,
  groupSpaceTasks,
  spaceCounts,
  type SpaceEvent,
  type SpaceTask,
} from "./logic";
import { openInSpace, useAllSpacesEvents, useAllSpacesTasks, useSpaceFilter } from "./queries";
import { SpaceEventRow, SpaceTaskRow } from "./rows";
import { SpaceChip, SpaceFilter } from "./space-chip";

/** Rows the dashboard lists before "all of them" leads to Tasks or Calendar. */
const HOME_ROWS = 8;
const UPCOMING_DAYS = 7;

/** Companies whose read failed, by name: the rest is on screen. */
function FailedNotice({ failed }: { failed: readonly string[] | undefined }) {
  const t = useTranslations("spaces.all");
  const locale = useLocale();
  const { spaces } = useSession();
  const label = useSpaceLabel();
  if (!failed?.length) return null;
  const names = failed.map((id) => label(spaces.find((space) => space.spaceId === id) ?? null));
  return <FormAlert>{t("failed", { names: formatList(names, locale) })}</FormAlert>;
}

function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-14 rounded-xl" />
      ))}
    </div>
  );
}

function Section({ title, count, tone, children, action }: {
  title: string;
  count?: number;
  tone?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const settings = useFormatSettings();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-1.5">
        <span className={cn("micro-label", tone)}>{title}</span>
        {count !== undefined && (
          <span className="text-xs text-ink-muted tabular-nums">{formatNumber(count, {}, settings)}</span>
        )}
        {action && <span className="ml-auto">{action}</span>}
      </h2>
      {children}
    </section>
  );
}

const GROUP_TONE: Partial<Record<TaskGroup, string>> = { overdue: "text-pink" };

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

/** Tasks of every company given to the person, in the groups of Tasks. */
export function AllSpacesTasksView() {
  const t = useTranslations("spaces.all");
  const tGroups = useTranslations("crmTasks.groups");
  const settings = useFormatSettings();
  const now = useMinuteClock();
  const tasks = useAllSpacesTasks();
  const groups = useMemo(
    () => groupSpaceTasks(tasks.data?.rows ?? [], now, settings).filter((group) => group.group !== "done"),
    [tasks.data, now, settings],
  );
  return (
    <div className="flex flex-col gap-6" data-testid="all-spaces-tasks">
      <PageHeader title={t("tasks.title")} description={t("tasks.description")} actions={<SpaceFilter />} />
      <FailedNotice failed={tasks.data?.failed} />
      {tasks.isPending ? (
        <ListSkeleton />
      ) : tasks.isError ? (
        <FormAlert>{t("loadFailed")}</FormAlert>
      ) : groups.length === 0 ? (
        <EmptyState icon={<ListChecksIcon />} title={t("tasks.emptyTitle")} description={t("tasks.emptyText")} />
      ) : (
        groups.map((group) => (
          <Section key={group.group} title={tGroups(group.group)} count={group.items.length} tone={GROUP_TONE[group.group]}>
            <ul data-stagger="" className="flex flex-col gap-2">
              {group.items.map((row) => (
                <SpaceTaskRow key={row.item.key} row={row} now={now} />
              ))}
            </ul>
          </Section>
        ))
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

/** The day a task is due on in the user's zone (a sales task by its moment, the others by their day). */
function taskDay(task: SpaceTask, timeZone: string): IsoDate | null {
  return dueDayOf(itemTiming(task.item), timeZone);
}

/** A week of every company: events and the person's tasks due, day by day. */
export function AllSpacesCalendarView() {
  const t = useTranslations("spaces.all");
  const tNav = useTranslations("calendar.nav");
  const locale = useLocale();
  const settings = useFormatSettings();
  const now = useMinuteClock();
  const today = todayIsoDate(settings, now);
  const [cursor, setCursor] = useState<IsoDate>(today);
  const days = useMemo(() => viewDays("week", cursor, settings.weekStartsOn), [cursor, settings.weekStartsOn]);
  const events = useAllSpacesEvents(days[0], days[days.length - 1], settings.timeZone);
  const tasks = useAllSpacesTasks();
  const byDay = useMemo(
    () => eventsByDay(events.data?.rows ?? [], days, settings.timeZone),
    [events.data, days, settings.timeZone],
  );
  const tasksByDay = useMemo(() => {
    const map = new Map<IsoDate, SpaceTask[]>();
    for (const task of tasks.data?.rows ?? []) {
      const day = taskDay(task, settings.timeZone);
      if (day && days.includes(day)) map.set(day, [...(map.get(day) ?? []), task]);
    }
    return map;
  }, [tasks.data, days, settings.timeZone]);
  const failed = [...new Set([...(events.data?.failed ?? []), ...(tasks.data?.failed ?? [])])];
  const range = `${formatCalendarDate(days[0], settings)} – ${formatCalendarDate(days[days.length - 1], settings)}`;

  return (
    <div className="flex flex-col gap-6" data-testid="all-spaces-calendar">
      <PageHeader title={t("calendar.title")} description={t("calendar.description")} actions={<SpaceFilter />} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label={tNav("previous.week")} title={tNav("previous.week")} onClick={() => setCursor(shiftCursor("week", cursor, -1))}>
          <ChevronLeftIcon aria-hidden />
        </Button>
        <Button variant="outline" onClick={() => setCursor(today)}>
          {tNav("today")}
        </Button>
        <Button variant="outline" size="icon" aria-label={tNav("next.week")} title={tNav("next.week")} onClick={() => setCursor(shiftCursor("week", cursor, 1))}>
          <ChevronRightIcon aria-hidden />
        </Button>
        <span className="text-sm font-semibold text-ink tabular-nums">{range}</span>
      </div>
      <FailedNotice failed={failed} />
      {events.isPending || tasks.isPending ? (
        <ListSkeleton rows={6} />
      ) : events.isError || tasks.isError ? (
        <FormAlert>{t("loadFailed")}</FormAlert>
      ) : (
        <div data-stagger="" className="flex flex-col gap-5">
          {days.map((day) => {
            const dayEvents = byDay.get(day) ?? [];
            const dayTasks = tasksByDay.get(day) ?? [];
            const date = isoDateToLocal(day);
            return (
              <Section
                key={day}
                title={`${formatWeekdayLong(date, locale)} ${formatCalendarDate(day, settings)}`}
                tone={day === today ? "text-violet" : undefined}
              >
                {dayEvents.length === 0 && dayTasks.length === 0 ? (
                  <p className="px-1 text-sm text-ink-muted">{t("calendar.emptyDay")}</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {dayEvents.map((row) => (
                      <SpaceEventRow key={`${row.space}:${row.event.id}`} row={row} />
                    ))}
                    {dayTasks.map((row) => (
                      <SpaceTaskRow key={row.item.key} row={row} now={now} />
                    ))}
                  </ul>
                )}
              </Section>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

/** The dashboard of every company: each company's counts, what is overdue or due today, the next days. */
export function AllSpacesHome() {
  const t = useTranslations("spaces.all");
  const settings = useFormatSettings();
  const now = useMinuteClock();
  const today = todayIsoDate(settings, now);
  const upcomingDays = useMemo(
    () => Array.from({ length: UPCOMING_DAYS }, (_, index) => addDaysIso(today, index)),
    [today],
  );
  const { shown } = useSpaceFilter();
  const label = useSpaceLabel();
  const tasks = useAllSpacesTasks();
  const events = useAllSpacesEvents(upcomingDays[0], upcomingDays[upcomingDays.length - 1], settings.timeZone);
  const groups = useMemo(() => groupSpaceTasks(tasks.data?.rows ?? [], now, settings), [tasks.data, now, settings]);
  const byDay = useMemo(
    () => eventsByDay(events.data?.rows ?? [], upcomingDays, settings.timeZone),
    [events.data, upcomingDays, settings.timeZone],
  );
  const todayEvents = byDay.get(today) ?? [];
  const urgent = groups
    .filter((group) => group.group === "overdue" || group.group === "today")
    .flatMap((group) => group.items);
  // Each event once, on its first shown day.
  const upcoming: SpaceEvent[] = [];
  const seen = new Set<string>();
  for (const day of upcomingDays) {
    for (const row of byDay.get(day) ?? []) {
      const key = `${row.space}:${row.event.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        upcoming.push(row);
      }
    }
  }
  const failed = [...new Set([...(events.data?.failed ?? []), ...(tasks.data?.failed ?? [])])];
  const loading = tasks.isPending || events.isPending;

  return (
    <div className="flex flex-col gap-6" data-testid="all-spaces-home">
      <PageHeader title={t("home.title")} description={t("home.description")} actions={<SpaceFilter />} />
      <FailedNotice failed={failed} />

      <div data-stagger="" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((space) => {
          const counts = spaceCounts(space.spaceId, groups, todayEvents);
          return (
            <GlowCard key={space.spaceId} className="flex flex-col gap-3 p-4" data-testid="all-spaces-company">
              <div className="flex items-center justify-between gap-2">
                <SpaceChip spaceId={space.spaceId} className="max-w-56" />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openInSpace(space.spaceId, "/app")}
                  aria-label={t("home.openCompany", { space: label(space) })}
                >
                  {t("home.open")}
                  <ChevronRightIcon aria-hidden />
                </Button>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    ["overdue", counts.overdue, counts.overdue ? "text-pink" : "text-ink"],
                    ["today", counts.today, "text-ink"],
                    ["events", counts.events, "text-ink"],
                  ] as const
                ).map(([key, value, tone]) => (
                  <div key={key} className="flex flex-col gap-0.5">
                    <dt className="text-xs text-ink-muted">{t(`home.counts.${key}`)}</dt>
                    <dd className={cn("text-xl font-semibold tabular-nums", tone)}>
                      {loading ? "–" : formatNumber(value, {}, settings)}
                    </dd>
                  </div>
                ))}
              </dl>
            </GlowCard>
          );
        })}
      </div>

      <Section
        title={t("home.urgent")}
        count={loading ? undefined : urgent.length}
        action={
          <Link href="/app/ukoly-crm" className="text-xs font-medium text-violet hover:underline">
            {t("home.allTasks")}
          </Link>
        }
      >
        {tasks.isPending ? (
          <ListSkeleton rows={3} />
        ) : urgent.length === 0 ? (
          <p className="px-1 text-sm text-ink-muted">{t("home.nothingUrgent")}</p>
        ) : (
          <ul data-stagger="" className="flex flex-col gap-2">
            {urgent.slice(0, HOME_ROWS).map((row) => (
              <SpaceTaskRow key={row.item.key} row={row} now={now} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={t("home.upcoming")}
        count={loading ? undefined : upcoming.length}
        action={
          <Link href="/app/kalendar" className="text-xs font-medium text-violet hover:underline">
            {t("home.allEvents")}
          </Link>
        }
      >
        {events.isPending ? (
          <ListSkeleton rows={3} />
        ) : upcoming.length === 0 ? (
          <p className="flex items-center gap-2 px-1 text-sm text-ink-muted">
            <CalendarDaysIcon aria-hidden className="size-4" />
            {t("home.noEvents")}
          </p>
        ) : (
          <ul data-stagger="" className="flex flex-col gap-2">
            {upcoming.slice(0, HOME_ROWS).map((row) => (
              <SpaceEventRow key={`${row.space}:${row.event.id}`} row={row} withDate />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

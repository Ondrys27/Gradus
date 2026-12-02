"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { FormAlert } from "@/components/ui/form-alert";
import { GlowCard } from "@/components/ui/glow-card";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveMembers } from "@/features/account/active-members";
import type { WorkspaceMember } from "@/features/account/members";
import { useSession } from "@/features/account/queries";
import {
  formatCalendarDate,
  formatMonthYear,
  formatNumber,
  isoDateToLocal,
  splitDuration,
  todayIsoDate,
  type IsoDate,
} from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { DailyBarChart } from "./daily-bar-chart";
import {
  periodRange,
  summarize,
  toBars,
  type Period,
  type PeriodKind,
  type Range,
  type Summary,
} from "./stats-logic";
import { useDailyMeetings, useDailySeconds } from "./stats-queries";
import { canDo } from "@/features/account/workspace";
import { useWorkspace } from "@/features/account/workspace-queries";
import { useAssignees } from "@/features/crm-tasks/queries";
import { useAssigneeName } from "@/features/crm-tasks/use-assignee-name";

const KINDS: PeriodKind[] = ["week", "month", "year"];

/** Time on the phone and meetings booked, one period switch for both charts. */
export function StatsCard() {
  const t = useTranslations("coldCalling.stats");
  const locale = useLocale();
  const settings = useFormatSettings();
  const [period, setPeriod] = useState<Period>({ kind: "week", offset: 0 });
  // The owner (and a worker allowed to see the others' statistics) sees the
  // whole space or one person; any other worker only ever themself.
  const [actor, setActor] = useState<string | null>(null);
  const members = useActiveMembers();
  const workspace = useWorkspace();
  const { user } = useSession();
  const seesOthers =
    workspace.role === "worker" && canDo(workspace, "cold_calling", "view_others_stats");
  const assignees = useAssignees();
  const nameOf = useAssigneeName();
  // The people of the company now (28.1), the same list for owner and worker.
  const people = useMemo<WorkspaceMember[] | null>(() => {
    if (workspace.role === "owner") {
      return members.data
        ? members.data
            .filter((member) => !member.isOwner && member.workerId)
            .map((member) => ({
              userId: member.userId,
              workerId: member.workerId!,
              name: member.name,
              avatarUrl: member.avatarUrl,
            }))
        : null;
    }
    if (!seesOthers || !assignees.data) return null;
    return assignees.data
      .filter((person) => person.userId !== user.id)
      .map((person) => ({
        userId: person.userId,
        workerId: person.userId,
        name: nameOf(person.userId),
        avatarUrl: null,
      }));
  }, [workspace.role, members.data, seesOthers, assignees.data, user.id, nameOf]);
  const today = todayIsoDate(settings);
  const range = useMemo(
    () => periodRange(period, today, settings.weekStartsOn),
    [period, today, settings.weekStartsOn],
  );
  const seconds = useDailySeconds(range, actor);
  const meetings = useDailyMeetings(range, actor);
  const n = (value: number, decimals = 0) => formatNumber(value, { decimals }, settings);

  function duration(total: number) {
    const { hours, minutes } = splitDuration(total);
    return hours > 0
      ? t("hoursMinutes", { hours: n(hours), minutes: String(minutes).padStart(2, "0") })
      : t("minutes", { minutes: n(minutes) });
  }
  function count(total: number) {
    return t("meetingCount", { count: total, formatted: n(total) });
  }

  return (
    <GlowCard interactive={false} className="flex flex-col gap-5" data-tutorial="call-stats">
      <div className="flex flex-col gap-3">
        <h2 className="micro-label">{t("title")}</h2>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label={t("period")}
            data-tutorial="call-stats-period"
            className="flex rounded-full border border-line p-0.5"
          >
            {KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={period.kind === kind}
                onClick={() => setPeriod({ kind, offset: 0 })}
                className={cn(
                  "h-11 cursor-pointer rounded-full px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-8",
                  period.kind === kind ? "bg-violet/20 text-ink" : "text-ink-soft hover:text-ink",
                )}
              >
                {t(`kinds.${kind}`)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={t("previous")}
              onClick={() => setPeriod((current) => ({ ...current, offset: current.offset - 1 }))}
              className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-8"
            >
              <ChevronLeftIcon aria-hidden className="size-4" />
            </button>
            <button
              type="button"
              aria-label={t("next")}
              disabled={period.offset >= 0}
              onClick={() => setPeriod((current) => ({ ...current, offset: current.offset + 1 }))}
              className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 disabled:cursor-not-allowed disabled:opacity-30 mouse:size-8"
            >
              <ChevronRightIcon aria-hidden className="size-4" />
            </button>
          </div>
        </div>
        <p className="text-sm text-ink-soft" aria-live="polite">
          {rangeLabel(period.kind, range, locale, settings)}
        </p>
        {people && people.length > 0 && (
          <PersonPicker members={people} value={actor} onChange={setActor} />
        )}
      </div>

      <ChartBlock
        title={t("timeTitle")}
        query={seconds}
        period={period}
        range={range}
        today={today}
        formatTotal={duration}
        renderChart={(bars) => (
          <DailyBarChart
            title={t("timeTitle")}
            bars={bars}
            kind={period.kind}
            color="violet"
            formatValue={duration}
            plot={(value) => Math.round(value / 60)}
            formatTick={(value) => n(value)}
          />
        )}
        unitNote={t("axisMinutes")}
      />
      <ChartBlock
        title={t("meetingsTitle")}
        query={meetings}
        period={period}
        range={range}
        today={today}
        formatTotal={count}
        formatAverage={(value) => n(value, 1)}
        renderChart={(bars) => (
          <DailyBarChart
            title={t("meetingsTitle")}
            bars={bars}
            kind={period.kind}
            color="teal"
            formatValue={count}
            formatTick={(value) => n(value)}
          />
        )}
      />
    </GlowCard>
  );

  function rangeLabel(kind: PeriodKind, value: Range, uiLocale: string, format: typeof settings) {
    if (kind === "month") return formatMonthYear(isoDateToLocal(value.from), uiLocale);
    if (kind === "year") return value.from.slice(0, 4);
    return t("range", {
      from: formatCalendarDate(value.from, format),
      to: formatCalendarDate(value.to, format),
    });
  }
}

/** Whose numbers: the whole space, the owner, or one worker (avatar and name). */
function PersonPicker({
  members,
  value,
  onChange,
}: {
  members: WorkspaceMember[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const t = useTranslations("coldCalling.stats");
  const { user } = useSession();
  const options: { id: string | null; label: string; member?: WorkspaceMember }[] = [
    { id: null, label: t("people.everyone") },
    { id: user.id, label: t("people.me") },
    ...members.map((member) => ({ id: member.userId, label: member.name, member })),
  ];
  return (
    <div
      role="group"
      aria-label={t("people.label")}
      data-tutorial="call-stats-people"
      className="flex flex-wrap gap-1.5"
    >
      {options.map((option) => (
        <button
          key={option.id ?? "all"}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={cn(
            "flex h-11 max-w-48 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-8",
            value === option.id
              ? "border-violet/50 bg-violet/20 text-ink"
              : "border-line text-ink-soft hover:text-ink",
          )}
        >
          {option.member && (
            <Avatar
              src={option.member.avatarUrl}
              name={option.member.name}
              presenceOf={option.member.userId}
              className="size-6 text-[10px]"
            />
          )}
          <span className="truncate">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

function ChartBlock({
  title,
  query,
  period,
  range,
  today,
  formatTotal,
  formatAverage,
  renderChart,
  unitNote,
}: {
  title: string;
  query: { data?: Map<IsoDate, number>; isPending: boolean; isError: boolean };
  period: Period;
  range: Range;
  today: IsoDate;
  formatTotal: (value: number) => string;
  /** Averages of small counts need a decimal; durations reuse formatTotal. */
  formatAverage?: (value: number) => string;
  renderChart: (bars: ReturnType<typeof toBars>) => ReactNode;
  unitNote?: string;
}) {
  const t = useTranslations("coldCalling.stats");
  const settings = useFormatSettings();

  let summary: Summary | null = null;
  if (query.data) summary = summarize(range, query.data, today);

  return (
    <section aria-label={title} className="flex flex-col gap-3 border-t border-line pt-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {unitNote && <span className="text-xs text-ink-muted">{unitNote}</span>}
      </div>
      {query.isPending ? (
        <Skeleton className="h-52 rounded-xl" />
      ) : query.isError || !query.data || !summary ? (
        <FormAlert>{t("loadFailed")}</FormAlert>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2">
            <Figure label={t("total")} value={formatTotal(summary.total)} />
            <Figure
              label={t("average")}
              value={formatAverage ? formatAverage(summary.average) : formatTotal(summary.average)}
            />
            <Figure
              label={t("best")}
              value={summary.best ? formatTotal(summary.best.value) : t("none")}
              hint={summary.best ? formatCalendarDate(summary.best.day, settings) : undefined}
            />
          </dl>
          {renderChart(toBars(period.kind, range, query.data, today))}
        </>
      )}
    </section>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="truncate text-base font-semibold text-ink tabular-nums">{value}</dd>
      {hint && <dd className="truncate text-xs text-ink-muted">{hint}</dd>}
    </div>
  );
}

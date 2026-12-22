"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import {
  ArrowRightIcon,
  BanknoteIcon,
  CalendarCheckIcon,
  CalendarClockIcon,
  CircleCheckBigIcon,
  CirclePlusIcon,
  CircleXIcon,
  FileSignatureIcon,
  FileTextIcon,
  ListPlusIcon,
  TrophyIcon,
  UserPlusIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { FormAlert } from "@/components/ui/form-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveMembers } from "@/features/account/active-members";
import { useCan, useWorkspaceId } from "@/features/account/workspace-queries";
import { ActorAvatar } from "@/features/account/members";
import { eventKind } from "@/features/calendar/calendar-logic";
import { ACTIVITY_ICONS } from "@/features/contacts/activity-panel";
import { useTargetTasks } from "@/features/crm-tasks/queries";
import {
  formatCalendarDate,
  formatCurrency,
  formatDateTime,
  todayIsoDate,
  type FormatSettings,
} from "@/lib/format";
import { useDealOffers } from "@/features/offers/queries";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useMinuteClock } from "@/features/crm-tasks/use-task-dialogs";
import { cn } from "@/lib/utils";
import { contactLabel } from "./board-logic";
import { isWrittenEntry, matchesQuery, passesFilter, type HistoryFilter } from "./history/entries";
import { DealEntryItem, type EntryNames } from "./history/entry-item";
import { plainEntry } from "./history/entry-text";
import {
  useDealActivities,
  useDealContacts,
  useDealEvents,
  useDealInvoices,
  useDealMeetings,
} from "./queries";
import { buildDealTimeline, type TimelineEntry } from "./timeline";
import type { Deal } from "./types";

type Tone = "neutral" | "green" | "pink" | "violet" | "gold" | "teal";

const TONE_CLASS: Record<Tone, string> = {
  neutral: "text-ink-soft",
  green: "text-green",
  pink: "text-pink",
  violet: "text-violet",
  gold: "text-gold",
  teal: "text-teal",
};

/**
 * The deal's history, newest first: what people wrote (33.1, set apart, the
 * text first) among what the app knows happened: made, stage changes with the
 * win or the loss and its reason, value and Close Date changes, contacts
 * added, tasks made and finished (with the note), meetings, e-mails and
 * invoices. Only the written entries change; everything comes from where it
 * lives (see buildDealTimeline). `filter` and `query` narrow it.
 */
export function DealActivityTimeline({
  deal,
  filter = "all",
  query = "",
  canWrite = false,
}: {
  deal: Deal;
  filter?: HistoryFilter;
  query?: string;
  canWrite?: boolean;
}) {
  const t = useTranslations("pipeline.timeline");
  const tHistory = useTranslations("pipeline.history");
  const settings = useFormatSettings();
  const canCalendar = useCan("calendar", "view");
  const canFinance = useCan("invoices", "view");
  const events = useDealEvents(deal.id);
  const contacts = useDealContacts(deal.id);
  const tasks = useTargetTasks("deal", deal.id);
  const meetings = useDealMeetings(deal.id, canCalendar);
  const activities = useDealActivities(deal.id);
  const invoices = useDealInvoices(deal.id, canFinance);
  const offers = useDealOffers(deal.id);
  const members = useActiveMembers();
  const spaceId = useWorkspaceId();
  const describe = useDescribe();
  const now = useMinuteClock();

  const pending =
    events.isPending ||
    contacts.isPending ||
    tasks.isPending ||
    activities.isPending ||
    (canCalendar && meetings.isPending) ||
    (canFinance && invoices.isPending);
  // The deal's own log is the core; the other parts drop out quietly when unreadable.
  const failed = events.isError;

  const entries = useMemo(
    () =>
      buildDealTimeline({
        deal,
        events: events.data ?? [],
        contacts: contacts.data ?? [],
        tasks: tasks.data ?? [],
        meetings: meetings.data ?? [],
        activities: activities.data ?? [],
        invoices: invoices.data ?? [],
        offers: offers.data ?? [],
        today: todayIsoDate(settings),
        timeZone: settings.timeZone,
      }),
    [
      deal,
      events.data,
      contacts.data,
      tasks.data,
      meetings.data,
      activities.data,
      invoices.data,
      offers.data,
      settings,
    ],
  );

  const names = useMemo<EntryNames>(() => {
    const people = new Map((members.data ?? []).map((member) => [member.userId, member]));
    const linked = new Map(
      (contacts.data ?? []).flatMap((link) =>
        link.contact ? [[link.contact_id, contactLabel(link.contact)] as const] : [],
      ),
    );
    return {
      person: (id) => people.get(id)?.name || null,
      avatar: (id) => people.get(id)?.avatarUrl ?? null,
      contact: (id) => linked.get(id) || null,
    };
  }, [members.data, contacts.data]);

  const written = useCallback(
    (entry: TimelineEntry) => entry.kind === "activity" && isWrittenEntry(entry.activity.type),
    [],
  );
  const shown = useMemo(
    () =>
      entries.filter((entry) => {
        const own = written(entry);
        if (!passesFilter(filter, own)) return false;
        if (!query.trim()) return true;
        const text =
          entry.kind === "activity"
            ? plainEntry(
                entry.activity.content ?? "",
                (id) => names.person(id) ?? "",
                (id) => names.contact(id) ?? "",
              )
            : "";
        const about = describe(entry);
        return matchesQuery(
          [text, about.title, about.detail ?? "", about.quote ?? ""].join(" "),
          query,
        );
      }),
    [entries, filter, query, names, describe, written],
  );

  if (pending) return <Skeleton className="h-24 rounded-xl" />;
  if (failed) return <FormAlert>{t("loadFailed")}</FormAlert>;
  if (!shown.length) {
    return (
      <p className="rounded-xl border border-dashed border-line px-3 py-4 text-sm text-ink-muted">
        {query.trim() ? tHistory("noMatch") : tHistory(`empty.${filter}`)}
      </p>
    );
  }

  return (
    <ol className="relative flex flex-col" data-testid="deal-timeline">
      {shown.map((entry, index) =>
        entry.kind === "activity" && written(entry) ? (
          <DealEntryItem
            key={entry.key}
            entry={entry.activity}
            dealId={deal.id}
            spaceId={spaceId}
            canWrite={canWrite}
            names={names}
            last={index === shown.length - 1}
            now={now}
          />
        ) : (
          <TimelineItem
            key={entry.key}
            about={describe(entry)}
            at={entry.at}
            last={index === shown.length - 1}
            settings={settings}
          />
        ),
      )}
    </ol>
  );
}

type Described = {
  icon: LucideIcon;
  tone: Tone;
  title: string;
  detail: string | null;
  quote: string | null;
  actorId: string | null;
  day: string | null;
};

/** What one automatic step of the history says: its icon, words and who did it. */
function useDescribe() {
  const t = useTranslations("pipeline.timeline");
  const tActivity = useTranslations("contacts.activity");
  const tCalendar = useTranslations("calendar");
  const settings = useFormatSettings();
  // Without the right to see amounts a change of value says only that it changed.
  const seeAmounts = useCan("pipeline", "see_amounts");
  return useCallback(
    (entry: TimelineEntry): Described => {
      const dash = t("none");
      const money = (value: number | null, currency: string) =>
        value === null || !seeAmounts ? dash : formatCurrency(value, currency, settings);
      const date = (value: string | null) => (value ? formatCalendarDate(value, settings) : dash);
      const base = { tone: "neutral" as Tone, detail: null, quote: null, actorId: null, day: null };
      switch (entry.kind) {
        case "created":
          return {
            ...base,
            icon: CirclePlusIcon,
            tone: "violet",
            title: t("created"),
            actorId: entry.actorId,
          };
        case "stage":
          return {
            ...base,
            icon: ArrowRightIcon,
            title: t("stage", { from: entry.from ?? dash, to: entry.to ?? dash }),
            actorId: entry.actorId,
          };
        case "won":
          return {
            ...base,
            icon: TrophyIcon,
            tone: "green",
            title: t("won"),
            actorId: entry.actorId,
          };
        case "lost":
          return {
            ...base,
            icon: CircleXIcon,
            tone: "pink",
            title: t("lost"),
            quote: entry.reason ? t("lostReason", { reason: entry.reason }) : null,
            actorId: entry.actorId,
          };
        case "value":
          return {
            ...base,
            icon: BanknoteIcon,
            title: t("value", {
              from: money(entry.from, entry.fromCurrency),
              to: money(entry.to, entry.toCurrency),
            }),
            actorId: entry.actorId,
          };
        case "closeDate":
          return {
            ...base,
            icon: CalendarClockIcon,
            title: t("closeDate", { from: date(entry.from), to: date(entry.to) }),
            actorId: entry.actorId,
          };
        case "contactAdded":
          return {
            ...base,
            icon: UserPlusIcon,
            tone: "teal",
            title: t("contactAdded", { name: entry.name ?? t("someContact") }),
            detail: entry.note,
            actorId: entry.actorId,
          };
        case "taskCreated":
          return {
            ...base,
            icon: ListPlusIcon,
            title: t("taskCreated"),
            detail: entry.task.title,
            actorId: entry.task.created_by,
          };
        case "taskDone":
          return {
            ...base,
            icon: CircleCheckBigIcon,
            tone: "green",
            title: t("taskDone"),
            detail: entry.task.title,
            quote: entry.task.completion_note,
            actorId: entry.task.completed_by,
          };
        case "meeting":
          return {
            ...base,
            icon: CalendarCheckIcon,
            tone: "teal",
            title: tCalendar(`kind.${eventKind(entry.meeting.kind)}`),
            detail: entry.meeting.title,
            actorId: entry.meeting.actor_id,
            day: entry.day,
          };
        case "activity":
          return {
            ...base,
            icon: ACTIVITY_ICONS[entry.activity.type],
            title: tActivity(`types.${entry.activity.type}`),
            quote: entry.activity.content,
            actorId: entry.activity.actor_id,
          };
        case "invoice":
          return {
            ...base,
            icon: FileTextIcon,
            tone: entry.step === "paid" ? "green" : entry.step === "cancelled" ? "pink" : "gold",
            title: t(`invoice.${entry.step}`, { number: entry.invoice.number ?? dash }),
            day: entry.day,
          };
        case "offer":
          return {
            ...base,
            icon: FileSignatureIcon,
            tone:
              entry.step === "accepted"
                ? "green"
                : entry.step === "declined"
                  ? "pink"
                  : entry.step === "expired"
                    ? "gold"
                    : "violet",
            title: t(`offer.${entry.step}`, {
              number: entry.offer.number
                ? entry.offer.version > 1
                  ? `${entry.offer.number} (v${entry.offer.version})`
                  : entry.offer.number
                : dash,
            }),
            detail:
              (entry.step === "accepted" || entry.step === "declined") && entry.offer.decision_name
                ? entry.offer.decision_name
                : null,
            quote:
              entry.step === "accepted" || entry.step === "declined" ? entry.offer.decision_message : null,
            day: entry.day,
          };
      }
    },
    [t, tActivity, tCalendar, settings, seeAmounts],
  );
}

function TimelineItem({
  about,
  at: when,
  last,
  settings,
}: {
  about: Described;
  at: number;
  last: boolean;
  settings: FormatSettings;
}): ReactNode {
  const { icon, tone, title, detail, quote, actorId, day } = about;
  const Icon = icon;
  const at = new Date(when);
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {/* The thread between the items; it stops at the last one. */}
      {!last && <span aria-hidden className="absolute top-8 bottom-0 left-3.5 w-px bg-line/70" />}
      <span
        className={cn(
          "relative grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface",
          TONE_CLASS[tone],
        )}
      >
        <Icon aria-hidden className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <span className="font-medium text-ink [overflow-wrap:anywhere]">{title}</span>
          <ActorAvatar actorId={actorId} className="size-5" />
          <time dateTime={at.toISOString()} className="text-xs text-ink-muted">
            {day ? formatCalendarDate(day, settings) : formatDateTime(at, settings)}
          </time>
        </p>
        {detail && <p className="text-sm text-ink-soft [overflow-wrap:anywhere]">{detail}</p>}
        {quote && (
          <p className="border-l-2 border-line pl-2 text-sm whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">
            {quote}
          </p>
        )}
      </div>
    </li>
  );
}

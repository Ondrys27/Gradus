import { z } from "zod";
import { APP_HOME_PATH, INVITES_PATH } from "@/lib/routes";
import { bookingAppPath } from "@/features/scheduler/booking/paths";
import { SCHEDULER_PATH } from "@/features/scheduler/types";
import { cashLowDedupeKey, type CashLowInput } from "./cash-plan";
import type { RuleType, SuggestionType } from "./suggestion-types";

/**
 * What Grady noticed, shared by the server (which writes jarvis_suggestions)
 * and the panel (which shows them). Rule suggestions are worded by the panel
 * from `grady.suggestion.<type>` with the stored params, so they follow the
 * interface language; insights and automatic actions carry Grady's own text.
 */

export {
  RULE_TYPES,
  isRuleType,
  reachesPeople,
  type RuleType,
  type SuggestionType,
} from "./suggestion-types";

/** Won deals are celebrated for a week, then the suggestion goes. */
export const WON_RECENT_DAYS = 7;
/** A task this many days past its deadline is worth a nudge. */
export const OVERDUE_AFTER_DAYS = 3;
/** Insights of the watch are about the moment; they go after a few days. */
export const INSIGHT_TTL_DAYS = 3;
/** At most this many suggestions of one kind at once. */
export const PER_RULE_LIMIT = 3;

/** Places in the app an action may open; nothing outside them. */
export const APP_PATHS = [
  APP_HOME_PATH,
  "/app/milniky",
  "/app/pipeline",
  "/app/kontakty",
  "/app/cold-calling",
  "/app/kalendar",
  "/app/finance",
  "/app/ukoly-crm",
  INVITES_PATH,
  SCHEDULER_PATH,
] as const;

export function isAppHref(href: string): boolean {
  if (!/^\/[A-Za-z0-9\-/?=&_]*$/.test(href) || href.includes("//")) return false;
  return APP_PATHS.some(
    (path) =>
      href === path ||
      href.startsWith(`${path}?`) ||
      // The dashboard is /app itself; everything below it is another section.
      (path !== APP_HOME_PATH && href.startsWith(`${path}/`)),
  );
}

const paramsSchema = z.record(z.string(), z.union([z.string(), z.number()])).optional();

export const suggestionActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("open"), href: z.string().refine(isAppHref), params: paramsSchema }),
  // An empty prompt means the panel words it from `grady.suggestion.<type>.prompt`.
  z.object({ kind: z.literal("ask"), prompt: z.string().max(500), params: paramsSchema }),
  z.object({
    kind: z.literal("undoTask"),
    taskId: z.uuid(),
    previousStatus: z.enum(["todo", "in_progress"]),
    params: paramsSchema,
  }),
]);
export type SuggestionAction = z.infer<typeof suggestionActionSchema>;

export type Suggestion = {
  id: string;
  type: SuggestionType;
  text: string;
  action: SuggestionAction;
  seen: boolean;
  createdAt: string;
  /**
   * A call or meeting outside the time window: the next time to reach people
   * (ISO), so the panel offers it for then instead of now. Null otherwise.
   */
  notBefore: string | null;
};

/** GET /api/grady?view=suggestions */
export type SuggestionsResponse = { suggestions: Suggestion[] };

// ---------------------------------------------------------------------------
// Rules: the instant triggers, evaluated without waiting for the watch.
// ---------------------------------------------------------------------------

export type RuleInputs = {
  wonDeals: { id: string; title: string; contactName: string | null }[];
  followUps: { total: number; firstName: string | null; tableId: string | null; today: string };
  stalledDeals: {
    id: string;
    title: string;
    stageName: string;
    enteredStageAt: string;
    days: number;
  }[];
  overdueTasks: {
    id: string;
    title: string;
    milestoneId: string;
    dueDate: string;
    daysLate: number;
  }[];
  readyMilestones: { id: string; title: string }[];
  /** Issued invoices past their due day and still unpaid. */
  overdueInvoices: {
    id: string;
    number: string;
    customer: string | null;
    dueOn: string;
    daysLate: number;
  }[];
  /** The user's own sales tasks past their due moment, oldest first. */
  overdueCrmTasks: {
    id: string;
    title: string;
    /** The deal or contact it belongs to, when the user may see it. */
    target: string | null;
    dueAt: string;
  }[];
  /** Invites into other companies waiting for this account (step 22.5); `who` = company · owner. */
  workerInvites: { id: string; who: string }[];
  /** Requests to see this account's calendar (30.3); optional for callers from before. */
  calendarRequests?: { id: string; who: string; level: string }[];
  /**
   * Bookings the user hosts (24.4): pending ones to approve, and confirmed
   * ones booked in the last two days. Optional for callers from before.
   */
  bookings?: {
    id: string;
    status: "pending" | "confirmed";
    guest: string;
    type: string;
    startsAt: string;
  }[];
  /**
   * The month plan says the capital drops below zero or the reserve this week
   * or later (21.1); null when the month is fine or has no plan. Optional for
   * callers from before the plan.
   */
  cashLow?: CashLowInput | null;
  /**
   * Meetings of the user's deals that ended lately with nothing written into
   * the deal's history since they began (33.1): "Zapsat, jak to dopadlo?".
   * Optional for callers from before.
   */
  meetingsToNote?: { eventId: string; dealId: string; deal: string; meeting: string }[];
};

export type RuleSuggestion = {
  type: RuleType;
  dedupeKey: string;
  /** Stored for the record; the panel words rule suggestions itself. */
  text: string;
  action: SuggestionAction;
};

export function ruleSuggestions(inputs: RuleInputs): RuleSuggestion[] {
  const out: RuleSuggestion[] = [];

  for (const deal of inputs.wonDeals.slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "dealWon",
      dedupeKey: `dealWon:${deal.id}`,
      text: `Deal won: ${deal.title}`,
      action: {
        kind: "ask",
        prompt: "",
        params: { deal: deal.title, contact: deal.contactName ?? "" },
      },
    });
  }

  if (inputs.followUps.total > 0) {
    const { tableId } = inputs.followUps;
    out.push({
      type: "followUps",
      dedupeKey: `followUps:${inputs.followUps.today}`,
      text: `${inputs.followUps.total} contacts to follow up today`,
      action: {
        kind: "open",
        href: tableId ? `/app/kontakty?table=${tableId}` : "/app",
        params: { count: inputs.followUps.total, name: inputs.followUps.firstName ?? "" },
      },
    });
  }

  for (const deal of inputs.stalledDeals.slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "stalledDeal",
      // A deal that moves on and stalls again is a new event.
      dedupeKey: `stalledDeal:${deal.id}:${deal.enteredStageAt.slice(0, 10)}`,
      text: `Deal stalled: ${deal.title}`,
      action: {
        kind: "ask",
        prompt: "",
        params: { deal: deal.title, stage: deal.stageName, days: deal.days },
      },
    });
  }

  for (const task of inputs.overdueTasks.slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "overdueTask",
      dedupeKey: `overdueTask:${task.id}:${task.dueDate}`,
      text: `Task overdue: ${task.title}`,
      action: {
        kind: "open",
        href: `/app/milniky/${task.milestoneId}`,
        params: { task: task.title, days: task.daysLate },
      },
    });
  }

  // Finishing a milestone is always the user's own act; Grady only points to it.
  for (const milestone of inputs.readyMilestones.slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "milestoneReady",
      dedupeKey: `milestoneReady:${milestone.id}`,
      text: `All tasks done: ${milestone.title}`,
      action: {
        kind: "open",
        href: `/app/milniky/${milestone.id}`,
        params: { milestone: milestone.title },
      },
    });
  }

  // Money owed: the user decides whether and how to remind the customer.
  for (const invoice of inputs.overdueInvoices.slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "overdueInvoice",
      dedupeKey: `overdueInvoice:${invoice.id}:${invoice.dueOn}`,
      text: `Invoice overdue: ${invoice.number}`,
      action: {
        kind: "open",
        href: `/app/finance/faktury/${invoice.id}`,
        params: {
          number: invoice.number,
          customer: invoice.customer ?? "",
          days: invoice.daysLate,
        },
      },
    });
  }

  // A task given to the user, due and not done. A call in it waits for the
  // time window (reachesPeople), the rest is offered at once.
  for (const task of inputs.overdueCrmTasks.slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "overdueCrmTask",
      // Moving the due moment makes it a new event.
      dedupeKey: `overdueCrmTask:${task.id}:${task.dueAt}`,
      text: `Task overdue: ${task.title}`,
      action: {
        kind: "open",
        href: `/app/ukoly-crm?task=${task.id}`,
        params: { task: task.title, target: task.target ?? "" },
      },
    });
  }

  // Money running short in the month plan: Grady only points to the plan.
  if (inputs.cashLow) {
    const low = inputs.cashLow;
    out.push({
      type: "cashLow",
      dedupeKey: cashLowDedupeKey(low),
      text: `Capital drops below ${low.threshold} ${low.currency} in week ${low.week} of ${low.month}`,
      action: {
        kind: "open",
        href: `/app/finance?tab=month&month=${low.month}`,
        params: {
          month: low.month,
          week: low.week,
          threshold: low.threshold,
          currency: low.currency,
          zero: low.threshold > 0 ? "no" : "yes",
          hasCause: low.cause ? "yes" : "no",
          cause: low.cause?.label ?? "",
          causeAmount: low.cause?.amount ?? 0,
          missing: low.missingIncomes,
        },
      },
    });
  }

  // An invite into another company: only the person decides, on the invites page.
  for (const invite of inputs.workerInvites.slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "workerInvite",
      dedupeKey: `workerInvite:${invite.id}`,
      text: "An invite into another company waits",
      action: { kind: "open", href: INVITES_PATH, params: { who: invite.who } },
    });
  }

  // Someone asks to see the calendar: only the person answers (allow, another level, decline).
  for (const request of (inputs.calendarRequests ?? []).slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "calendarShareRequest",
      dedupeKey: `calendarShareRequest:${request.id}`,
      text: "Someone asks to see your calendar",
      action: {
        kind: "open",
        href: `/app/kalendar?shareRequest=${request.id}`,
        params: { who: request.who, level: request.level },
      },
    });
  }

  // A booking only the host decides on (approve or decline), or a new one to know about.
  for (const booking of (inputs.bookings ?? []).slice(0, PER_RULE_LIMIT)) {
    const type = booking.status === "pending" ? "bookingPending" : "bookingNew";
    out.push({
      type,
      // A moved booking is a new event.
      dedupeKey: `${type}:${booking.id}`,
      text: type === "bookingPending" ? "A booking waits for approval" : "A new booking",
      action: {
        kind: "open",
        href: bookingAppPath(booking.id),
        params: { guest: booking.guest, type: booking.type, startsAt: booking.startsAt },
      },
    });
  }

  // After a meeting of a deal: one line written now is worth more than a memory tomorrow.
  for (const meeting of (inputs.meetingsToNote ?? []).slice(0, PER_RULE_LIMIT)) {
    out.push({
      type: "dealMeetingOutcome",
      dedupeKey: `dealMeetingOutcome:${meeting.eventId}`,
      text: `How did the meeting go: ${meeting.deal}`,
      action: {
        kind: "open",
        href: `/app/pipeline?deal=${meeting.dealId}`,
        params: { deal: meeting.deal, meeting: meeting.meeting, dealId: meeting.dealId },
      },
    });
  }

  return out;
}

/** Whole days between two instants, rounded down. */
export function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 86_400_000);
}

/** Whole days between two calendar dates (YYYY-MM-DD). */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

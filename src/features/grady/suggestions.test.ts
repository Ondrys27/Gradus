import { describe, expect, it } from "vitest";
import {
  calendarDaysBetween,
  isAppHref,
  reachesPeople,
  ruleSuggestions,
  suggestionActionSchema,
  type RuleInputs,
} from "./suggestions";

const EMPTY: RuleInputs = {
  wonDeals: [],
  followUps: { total: 0, firstName: null, tableId: null, today: "2026-09-28" },
  stalledDeals: [],
  overdueTasks: [],
  readyMilestones: [],
  overdueInvoices: [],
  overdueCrmTasks: [],
  workerInvites: [],
};

describe("ruleSuggestions", () => {
  it("says nothing when nothing happened", () => {
    expect(ruleSuggestions(EMPTY)).toEqual([]);
  });

  it("points an invite into another company to the invites page, once per invite", () => {
    const rules = ruleSuggestions({
      ...EMPTY,
      workerInvites: [{ id: "i1", who: "Novák s.r.o. · Václav Novák" }],
    });
    expect(rules).toEqual([
      expect.objectContaining({
        type: "workerInvite",
        dedupeKey: "workerInvite:i1",
        action: {
          kind: "open",
          href: "/app/pozvanky",
          params: { who: "Novák s.r.o. · Václav Novák" },
        },
      }),
    ]);
    expect(isAppHref("/app/pozvanky")).toBe(true);
  });

  it("asks how a meeting of a deal went, once per meeting, opening the deal", () => {
    const deal = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const rules = ruleSuggestions({
      ...EMPTY,
      meetingsToNote: [{ eventId: "e1", dealId: deal, deal: "Web pro pekárnu", meeting: "Schůzka" }],
    });
    expect(rules).toEqual([
      expect.objectContaining({
        type: "dealMeetingOutcome",
        dedupeKey: "dealMeetingOutcome:e1",
        action: {
          kind: "open",
          href: `/app/pipeline?deal=${deal}`,
          params: { deal: "Web pro pekárnu", meeting: "Schůzka", dealId: deal },
        },
      }),
    ]);
    expect(isAppHref(`/app/pipeline?deal=${deal}`)).toBe(true);
    expect(suggestionActionSchema.safeParse(rules[0]!.action).success).toBe(true);
  });

  it("points a booking to approve and a new booking to the booking in the scheduler", () => {
    const rules = ruleSuggestions({
      ...EMPTY,
      bookings: [
        { id: "b1", status: "pending", guest: "Jana", type: "Konzultace", startsAt: "2026-11-12T13:00:00Z" },
        { id: "b2", status: "confirmed", guest: "Petr", type: "Úvodní hovor", startsAt: "2026-11-13T09:00:00Z" },
      ],
    });
    expect(rules).toEqual([
      expect.objectContaining({
        type: "bookingPending",
        dedupeKey: "bookingPending:b1",
        action: {
          kind: "open",
          href: "/app/planovac?tab=bookings&booking=b1",
          params: { guest: "Jana", type: "Konzultace", startsAt: "2026-11-12T13:00:00Z" },
        },
      }),
      expect.objectContaining({ type: "bookingNew", dedupeKey: "bookingNew:b2" }),
    ]);
    expect(isAppHref("/app/planovac?tab=bookings&booking=b1")).toBe(true);
  });

  it("warns about money running short in the month plan, keyed by what it says", () => {
    const cashLow = {
      month: "2026-11",
      week: 4,
      threshold: 5000,
      currency: "CZK",
      cause: { label: "Nájem", amount: 12000 },
      missingIncomes: 2,
    };
    const [rule] = ruleSuggestions({ ...EMPTY, cashLow });
    expect(rule.type).toBe("cashLow");
    expect(rule.dedupeKey).toMatch(/^cashLow:2026-11:4:5000:2:[a-z0-9]+-12000$/);
    expect(rule.action).toEqual({
      kind: "open",
      href: "/app/finance?tab=month&month=2026-11",
      params: {
        month: "2026-11",
        week: 4,
        threshold: 5000,
        currency: "CZK",
        zero: "no",
        hasCause: "yes",
        cause: "Nájem",
        causeAmount: 12000,
        missing: 2,
      },
    });
    expect(suggestionActionSchema.safeParse(rule.action).success).toBe(true);
    // Another missing income or another week is a new suggestion; the old one retires.
    const [later] = ruleSuggestions({ ...EMPTY, cashLow: { ...cashLow, missingIncomes: 3 } });
    expect(later.dedupeKey).not.toBe(rule.dedupeKey);
    const [zero] = ruleSuggestions({
      ...EMPTY,
      cashLow: { ...cashLow, threshold: 0, cause: null },
    });
    expect(zero.action.params).toMatchObject({
      zero: "yes",
      hasCause: "no",
      cause: "",
      causeAmount: 0,
    });
    expect(ruleSuggestions({ ...EMPTY, cashLow: null })).toEqual([]);
  });

  it("turns each instant trigger into one suggestion with a stable key", () => {
    const rules = ruleSuggestions({
      wonDeals: [{ id: "d1", title: "Acme", contactName: "Jana" }],
      followUps: { total: 4, firstName: "Petr", tableId: "t1", today: "2026-09-28" },
      stalledDeals: [
        {
          id: "d2",
          title: "Beta",
          stageName: "Offer",
          enteredStageAt: "2026-09-01T10:00:00Z",
          days: 27,
        },
      ],
      overdueTasks: [
        { id: "k1", title: "Call", milestoneId: "m1", dueDate: "2026-09-20", daysLate: 8 },
      ],
      readyMilestones: [{ id: "m2", title: "Launch" }],
      overdueInvoices: [
        {
          id: "0f4f8b6e-0000-4000-8000-000000000001",
          number: "2026-0007",
          customer: "Acme",
          dueOn: "2026-09-20",
          daysLate: 8,
        },
      ],
      overdueCrmTasks: [],
      workerInvites: [],
    });

    expect(rules.map((r) => [r.type, r.dedupeKey])).toEqual([
      ["dealWon", "dealWon:d1"],
      ["followUps", "followUps:2026-09-28"],
      ["stalledDeal", "stalledDeal:d2:2026-09-01"],
      ["overdueTask", "overdueTask:k1:2026-09-20"],
      ["milestoneReady", "milestoneReady:m2"],
      ["overdueInvoice", "overdueInvoice:0f4f8b6e-0000-4000-8000-000000000001:2026-09-20"],
    ]);
    // An overdue invoice opens its own page, with what the panel words it from.
    expect(rules[5].action).toEqual({
      kind: "open",
      href: "/app/finance/faktury/0f4f8b6e-0000-4000-8000-000000000001",
      params: { number: "2026-0007", customer: "Acme", days: 8 },
    });
    expect(rules[1].action).toEqual({
      kind: "open",
      href: "/app/kontakty?table=t1",
      params: { count: 4, name: "Petr" },
    });
    expect(rules[2].action).toMatchObject({ kind: "ask", prompt: "", params: { days: 27 } });
    // A milestone is only pointed to, never finished.
    expect(rules[4].action).toEqual({
      kind: "open",
      href: "/app/milniky/m2",
      params: { milestone: "Launch" },
    });
    for (const rule of rules)
      expect(suggestionActionSchema.safeParse(rule.action).success).toBe(true);
  });

  it("keeps at most three of a kind", () => {
    const deals = Array.from({ length: 6 }, (_, i) => ({
      id: `d${i}`,
      title: `Deal ${i}`,
      contactName: null,
    }));
    expect(ruleSuggestions({ ...EMPTY, wonDeals: deals })).toHaveLength(3);
  });
});

describe("suggestion actions", () => {
  it("opens only places inside the app", () => {
    expect(isAppHref("/app/pipeline")).toBe(true);
    expect(isAppHref("/app/milniky/5b2c")).toBe(true);
    expect(isAppHref("/app/kontakty?table=abc")).toBe(true);
    expect(isAppHref("https://evil.example")).toBe(false);
    expect(isAppHref("//evil.example")).toBe(false);
    expect(isAppHref("/app/nastaveni")).toBe(false);
    expect(isAppHref("/pipelinex")).toBe(false);
    expect(isAppHref("javascript:alert(1)")).toBe(false);
    expect(
      suggestionActionSchema.safeParse({ kind: "open", href: "https://evil.example" }).success,
    ).toBe(false);
    expect(
      suggestionActionSchema.safeParse({
        kind: "undoTask",
        taskId: "not-a-uuid",
        previousStatus: "todo",
      }).success,
    ).toBe(false);
  });

  it("counts calendar days", () => {
    expect(calendarDaysBetween("2026-09-20", "2026-09-28")).toBe(8);
    expect(calendarDaysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });
});

describe("overdue sales tasks", () => {
  const task = {
    id: "0f4f8b6e-0000-4000-8000-0000000000c1",
    title: "Zavolat Novákovi kvůli nabídce",
    target: "Pekárna Novák",
    dueAt: "2026-09-28T13:00:00.000Z",
  };

  it("opens the task in Tasks, once per due moment", () => {
    const [rule] = ruleSuggestions({ ...EMPTY, overdueCrmTasks: [task] });
    expect(rule).toMatchObject({
      type: "overdueCrmTask",
      dedupeKey: `overdueCrmTask:${task.id}:${task.dueAt}`,
      action: {
        kind: "open",
        href: `/app/ukoly-crm?task=${task.id}`,
        params: { task: task.title, target: "Pekárna Novák" },
      },
    });
    expect(isAppHref(`/app/ukoly-crm?task=${task.id}`)).toBe(true);
    const [moved] = ruleSuggestions({
      ...EMPTY,
      overdueCrmTasks: [{ ...task, dueAt: "2026-09-29T07:00:00.000Z" }],
    });
    expect(moved.dedupeKey).not.toBe(rule.dedupeKey);
  });

  it("waits for the time window only when the task means calling or meeting someone", () => {
    const [call] = ruleSuggestions({ ...EMPTY, overdueCrmTasks: [task] });
    const [prepare] = ruleSuggestions({
      ...EMPTY,
      overdueCrmTasks: [{ ...task, title: "Připravit ceník" }],
    });
    expect(reachesPeople(call.type, undefined, call.text)).toBe(true);
    expect(reachesPeople(prepare.type, undefined, prepare.text)).toBe(false);
  });
});

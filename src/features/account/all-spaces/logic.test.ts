import { describe, expect, it } from "vitest";
import type { CrmTask, ListItem } from "@/features/crm-tasks/types";
import { DEFAULT_FORMAT_SETTINGS, type FormatSettings } from "@/lib/format";
import { readAllSpacesCookie } from "../space-cookie";
import {
  allSpacesPage,
  eventPath,
  eventsByDay,
  groupSpaceTasks,
  openInSpaceHref,
  parseHiddenSpaces,
  shownSpaces,
  spaceCounts,
  spaceTones,
  taskItemPath,
  toggleHidden,
  type AllSpacesEvent,
  type SpaceTask,
} from "./logic";

const OWN = "11111111-1111-4111-8111-111111111111";
const A = "22222222-2222-4222-8222-222222222222";
const B = "33333333-3333-4333-8333-333333333333";
const C = "44444444-4444-4444-8444-444444444444";
const SPACES = [
  { spaceId: OWN, role: "owner" as const },
  { spaceId: A, role: "worker" as const },
  { spaceId: B, role: "worker" as const },
];

const PRAGUE: FormatSettings = { ...DEFAULT_FORMAT_SETTINGS, timeZone: "Europe/Prague", weekStartsOn: 1 };
// Wednesday 4 November 2026, 10:00 in Prague (UTC+1).
const NOW = new Date("2026-11-04T09:00:00Z");

function crm(id: string, dueAt: string): ListItem {
  const task = {
    id,
    title: `Task ${id}`,
    description: null,
    due_at: dueAt,
    duration_minutes: 15,
    assignee_id: OWN,
    deal_id: null,
    contact_id: null,
    status: "open",
    completed_at: null,
    completed_by: null,
    completion_note: null,
    created_by: OWN,
    created_at: "2026-11-01T08:00:00Z",
    deal: null,
    contact: null,
  } as CrmTask;
  return { kind: "crm", key: `crm:${id}`, task };
}

function event(id: string, startsAt: string, endsAt: string | null, allDay = false): AllSpacesEvent {
  return { id, title: id, kind: "meeting", starts_at: startsAt, ends_at: endsAt, all_day: allDay, source: null, deal_id: null };
}

describe("the view cookie", () => {
  it("is on only with the exact value", () => {
    expect(readAllSpacesCookie("a=1; space_view=all")).toBe(true);
    expect(readAllSpacesCookie("space_view=allx")).toBe(false);
    expect(readAllSpacesCookie("active_space=all")).toBe(false);
    expect(readAllSpacesCookie(null)).toBe(false);
  });
});

describe("allSpacesPage", () => {
  it("shows every company on the dashboard, Tasks and Calendar", () => {
    expect(allSpacesPage("/app")).toBe("all");
    expect(allSpacesPage("/app/ukoly-crm")).toBe("all");
    expect(allSpacesPage("/app/kalendar/")).toBe("all");
  });

  it("asks for a company in the sections of one company", () => {
    for (const path of ["/app/kontakty", "/app/kontakty/abc", "/app/pipeline", "/app/finance", "/app/firma", "/app/zpravy", "/app/milniky/x", "/app/planovac", "/app/odmeny"]) {
      expect(allSpacesPage(path)).toBe("pick");
    }
  });

  it("leaves pages outside the sections alone", () => {
    expect(allSpacesPage("/app/nastaveni")).toBe("pass");
    expect(allSpacesPage("/app/pozvanky")).toBe("pass");
  });
});

describe("spaceTones", () => {
  it("keeps the own company violet and gives the others their own colours in order", () => {
    const tones = spaceTones([...SPACES, { spaceId: C, role: "worker" }]);
    expect(tones.get(OWN)).toBe("violet");
    expect(tones.get(A)).toBe("teal");
    expect(tones.get(B)).toBe("gold");
    expect(tones.get(C)).toBe("green");
  });

  it("starts over after the last colour", () => {
    const many = Array.from({ length: 5 }, (_, index) => ({
      spaceId: `5555555${index}-5555-4555-8555-555555555555`,
      role: "worker" as const,
    }));
    const tones = spaceTones(many);
    expect(tones.get(many[4].spaceId)).toBe(tones.get(many[0].spaceId));
  });
});

describe("the filter Companies", () => {
  it("reads back only ids, once each", () => {
    expect(parseHiddenSpaces(JSON.stringify([A, A, "x", 3, B]))).toEqual([A, B]);
    expect(parseHiddenSpaces("not json")).toEqual([]);
    expect(parseHiddenSpaces(null)).toEqual([]);
  });

  it("shows the ticked companies and never none", () => {
    expect(shownSpaces(SPACES, [A]).map((space) => space.spaceId)).toEqual([OWN, B]);
    expect(shownSpaces(SPACES, [OWN, A, B]).map((space) => space.spaceId)).toEqual([OWN, A, B]);
  });

  it("unticks and ticks again, but keeps the last ticked one", () => {
    expect(toggleHidden(SPACES, [], A)).toEqual([A]);
    expect(toggleHidden(SPACES, [A], A)).toEqual([]);
    expect(toggleHidden(SPACES, [A, B], OWN)).toEqual([A, B]);
    // A company the account left drops out of the list.
    expect(toggleHidden(SPACES, [C], A)).toEqual([A]);
  });
});

describe("opening a record", () => {
  it("goes through the company's link, marked as from All companies", () => {
    expect(openInSpaceHref(A, "/app/ukoly-crm?task=t1")).toBe(
      `/app/prostor/${A}?next=%2Fapp%2Fukoly-crm%3Ftask%3Dt1&via=all`,
    );
  });

  it("opens each kind of task in Tasks", () => {
    expect(taskItemPath(crm("t1", "2026-11-04T10:00:00Z"))).toBe("/app/ukoly-crm?task=t1");
  });

  it("opens an event on its day in the user's zone, a delivery date at its deal", () => {
    // 23:30 UTC on the 4th is already the 5th in Prague.
    expect(eventPath(event("e1", "2026-11-04T23:30:00Z", null), "Europe/Prague")).toBe(
      "/app/kalendar?event=e1&date=2026-11-05",
    );
    expect(
      eventPath({ ...event("e2", "2026-11-04T10:00:00Z", null), source: "deal_deadline", deal_id: "d1" }, "Europe/Prague"),
    ).toBe("/app/pipeline?deal=d1");
  });
});

describe("eventsByDay", () => {
  const days = ["2026-11-04", "2026-11-05", "2026-11-06"];

  it("puts events on their days in the user's zone, all-day first, then by time", () => {
    const rows = [
      { space: A, event: event("late", "2026-11-04T15:00:00Z", "2026-11-04T16:00:00Z") },
      { space: OWN, event: event("early", "2026-11-04T07:00:00Z", "2026-11-04T08:00:00Z") },
      { space: B, event: event("allday", "2026-11-03T23:00:00Z", "2026-11-03T23:00:00Z", true) },
    ];
    const byDay = eventsByDay(rows, days, "Europe/Prague");
    expect(byDay.get("2026-11-04")?.map((row) => row.event.id)).toEqual(["allday", "early", "late"]);
    expect(byDay.get("2026-11-05")).toEqual([]);
  });

  it("lists an event over several days on each of them, but not past a midnight end", () => {
    const rows = [
      { space: A, event: event("trip", "2026-11-04T08:00:00Z", "2026-11-06T09:00:00Z") },
      { space: A, event: event("toMidnight", "2026-11-05T21:00:00Z", "2026-11-05T23:00:00Z") },
    ];
    const byDay = eventsByDay(rows, days, "Europe/Prague");
    expect(byDay.get("2026-11-04")?.map((row) => row.event.id)).toEqual(["trip"]);
    expect(byDay.get("2026-11-05")?.map((row) => row.event.id)).toEqual(["trip", "toMidnight"]);
    expect(byDay.get("2026-11-06")?.map((row) => row.event.id)).toEqual(["trip"]);
  });
});

describe("tasks of every company", () => {
  const tasks: SpaceTask[] = [
    { space: A, item: crm("overdue", "2026-11-03T09:00:00Z") },
    { space: OWN, item: crm("today", "2026-11-04T14:00:00Z") },
    { space: A, item: crm("today2", "2026-11-04T12:00:00Z") },
    { space: B, item: crm("later", "2026-11-20T09:00:00Z") },
  ];

  it("fall into the groups of Tasks, oldest first, across companies", () => {
    const groups = groupSpaceTasks(tasks, NOW, PRAGUE);
    expect(groups.map((group) => group.group)).toEqual(["overdue", "today", "later"]);
    expect(groups[1].items.map((task) => task.item.task.id)).toEqual(["today2", "today"]);
  });

  it("are counted per company with today's events", () => {
    const groups = groupSpaceTasks(tasks, NOW, PRAGUE);
    const todayEvents = [{ space: A, event: event("e", "2026-11-04T10:00:00Z", null) }];
    expect(spaceCounts(A, groups, todayEvents)).toEqual({ overdue: 1, today: 1, events: 1 });
    expect(spaceCounts(B, groups, todayEvents)).toEqual({ overdue: 0, today: 0, events: 0 });
  });
});

import type { Tone } from "@/components/ui/tone";
import { isActivePath, navItems, workerOnlyItems } from "@/components/layout/nav-items";
import { taskPath } from "@/features/task-collab/notify-logic";
import { groupTasks, type TaskGroup } from "@/features/crm-tasks/logic";
import { itemTiming } from "@/features/crm-tasks/timing";
import type { ListItem } from "@/features/crm-tasks/types";
import { instantToZonedParts, type FormatSettings, type IsoDate } from "@/lib/format";
import { SPACE_LINK_PATH } from "@/lib/routes";
import { isSpaceId } from "../space-cookie";
import type { SpaceMembership } from "../spaces";

/**
 * "All companies" (36.6): the person's tasks, dates and notifications of every
 * company at once. Only the dashboard, Tasks and Calendar (and the bell) show
 * it; every other section belongs to one company and asks which. Each row is
 * read in its own company with that company's rights (data.ts) and carries the
 * company's label; opening one switches into its company first.
 */

/** The sections that show every company at once. */
const ALL_SPACES_KEYS = new Set(["dashboard", "tasks", "calendar"]);

/**
 * What a page does in "All companies": `all` shows every company, `pick`
 * (a section of one company) asks which company to open it in, `pass` is a
 * page outside the sections (settings, invites), left as it is.
 */
export function allSpacesPage(pathname: string): "all" | "pick" | "pass" {
  const path = pathname.replace(/\/+$/, "") || "/";
  const section = [...navItems, ...workerOnlyItems].find((item) => isActivePath(path, item.href));
  if (!section) return "pass";
  return ALL_SPACES_KEYS.has(section.key) ? "all" : "pick";
}

/** Colours of companies of others, in the switcher's order; the own company is violet as its stripe. */
const FOREIGN_TONES: readonly Tone[] = ["teal", "gold", "green", "pink"];

/**
 * Each company's colour for its label: the own one violet (as SpaceStripe),
 * the others teal, gold, green, pink in the switcher's order, then again.
 */
export function spaceTones(spaces: readonly Pick<SpaceMembership, "spaceId" | "role">[]): Map<string, Tone> {
  const tones = new Map<string, Tone>();
  let next = 0;
  for (const space of spaces) {
    if (space.role === "owner") tones.set(space.spaceId, "violet");
    else {
      tones.set(space.spaceId, FOREIGN_TONES[next % FOREIGN_TONES.length]);
      next += 1;
    }
  }
  return tones;
}

/** The filter "Companies" on this device: the companies unticked (new ones show by default). */
export const HIDDEN_SPACES_KEY = "gradus.allSpaces.hidden";

/** The stored list read back: only ids, at most one per company. */
export function parseHiddenSpaces(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? [...new Set(value.filter(isSpaceId))].slice(0, 50) : [];
  } catch {
    return [];
  }
}

/** The companies the views read: all but the unticked; never none (the last one stays). */
export function shownSpaces<T extends Pick<SpaceMembership, "spaceId">>(
  spaces: readonly T[],
  hidden: readonly string[],
): T[] {
  const shown = spaces.filter((space) => !hidden.includes(space.spaceId));
  return shown.length ? shown : [...spaces];
}

/** Ticks or unticks one company; the last ticked one can not be unticked. */
export function toggleHidden(
  spaces: readonly Pick<SpaceMembership, "spaceId">[],
  hidden: readonly string[],
  spaceId: string,
): string[] {
  const known = new Set(spaces.map((space) => space.spaceId));
  const current = hidden.filter((id) => known.has(id));
  if (current.includes(spaceId)) return current.filter((id) => id !== spaceId);
  if (spaces.length - current.length <= 1) return current;
  return [...current, spaceId];
}

/**
 * A record of a company opened from "All companies": through the company's
 * link, which switches into it (and ends the view), then the record's page.
 */
export function openInSpaceHref(space: string, path: string): string {
  return `${SPACE_LINK_PATH}/${encodeURIComponent(space)}?next=${encodeURIComponent(path)}&via=all`;
}

/** Where a task opens in its company: its detail in Tasks. */
export function taskItemPath(item: ListItem): string {
  return taskPath(item.kind, item.task.id);
}

/** What the views need of an event of any company. */
export type AllSpacesEvent = {
  id: string;
  title: string;
  kind: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  source: string | null;
  deal_id: string | null;
  is_demo?: boolean | null;
};

/** Where an event opens in its company: on its day in the calendar; a deal's delivery date opens the deal. */
export function eventPath(event: AllSpacesEvent, timeZone: string): string {
  if (event.source === "deal_deadline" && event.deal_id) {
    return `/app/pipeline?deal=${encodeURIComponent(event.deal_id)}`;
  }
  const day = instantToZonedParts(new Date(event.starts_at), timeZone).date;
  return `/app/kalendar?event=${encodeURIComponent(event.id)}&date=${day}`;
}

export type SpaceTask = { space: string; item: ListItem };
export type SpaceEvent = { space: string; event: AllSpacesEvent };

/** The tasks of every company in the groups of Tasks (Overdue, Today, …), each group oldest first. */
export function groupSpaceTasks(
  tasks: readonly SpaceTask[],
  now: Date,
  settings: FormatSettings,
): { group: TaskGroup; items: SpaceTask[] }[] {
  return groupTasks([...tasks], (task) => itemTiming(task.item), now, settings);
}

/**
 * Events of every company by day in the user's zone, in time order; an event
 * over several days is listed on each of them within the shown days. All-day
 * events first on their day.
 */
export function eventsByDay(
  events: readonly SpaceEvent[],
  days: readonly IsoDate[],
  timeZone: string,
): Map<IsoDate, SpaceEvent[]> {
  const byDay = new Map<IsoDate, SpaceEvent[]>(days.map((day) => [day, []]));
  const sorted = [...events].sort(
    (a, b) =>
      Number(b.event.all_day) - Number(a.event.all_day) ||
      Date.parse(a.event.starts_at) - Date.parse(b.event.starts_at) ||
      a.event.title.localeCompare(b.event.title),
  );
  for (const row of sorted) {
    const first = instantToZonedParts(new Date(row.event.starts_at), timeZone).date;
    let last = first;
    if (row.event.ends_at) {
      const end = new Date(row.event.ends_at);
      // An end exactly at midnight belongs to the day before (a timed event); an all-day end is its last day.
      const endParts = instantToZonedParts(row.event.all_day ? end : new Date(end.getTime() - 1), timeZone);
      if (endParts.date > first) last = endParts.date;
    }
    for (const day of days) {
      if (day >= first && day <= last) byDay.get(day)?.push(row);
    }
  }
  return byDay;
}

/** A company's counts on the dashboard: overdue and today's tasks, today's events. */
export function spaceCounts(
  spaceId: string,
  groups: { group: TaskGroup; items: SpaceTask[] }[],
  todayEvents: readonly SpaceEvent[],
): { overdue: number; today: number; events: number } {
  const count = (group: TaskGroup) =>
    groups.find((entry) => entry.group === group)?.items.filter((task) => task.space === spaceId).length ?? 0;
  return {
    overdue: count("overdue"),
    today: count("today"),
    events: todayEvents.filter((row) => row.space === spaceId).length,
  };
}

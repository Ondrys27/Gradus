import { addDays, differenceInCalendarDays, getISOWeek, getISOWeekYear, startOfISOWeek } from "date-fns";
import { isoDateToLocal, localToIsoDate, type IsoDate } from "@/lib/format";

/**
 * Weekly milestones and target dates (34.1), without React. A week is an ISO
 * week, Monday to Sunday ("Týden 49 (30. 11.–6. 12.)", target date the
 * Sunday); milestones.week_start keeps its Monday so the next week finds the
 * previous one. Vitest in week-milestone.test.ts.
 */

export type WeekDraft = {
  /** ISO week number, 1–53. */
  week: number;
  year: number;
  /** Monday. */
  start: IsoDate;
  /** Sunday: the target date of the milestone. */
  end: IsoDate;
};

/** The ISO week a day falls in. */
export function weekOf(day: IsoDate): WeekDraft {
  const date = isoDateToLocal(day);
  const monday = startOfISOWeek(date);
  return {
    week: getISOWeek(date),
    year: getISOWeekYear(date),
    start: localToIsoDate(monday),
    end: localToIsoDate(addDays(monday, 6)),
  };
}

/** The week before (its Monday is seven days earlier). */
export function previousWeek(week: WeekDraft): WeekDraft {
  return weekOf(localToIsoDate(addDays(isoDateToLocal(week.start), -7)));
}

/**
 * Where a target date stands today: days left (0 = today), or overdue. A
 * completed milestone or a done task has no countdown.
 */
export function deadlineState(
  date: IsoDate | null | undefined,
  today: IsoDate,
  finished = false,
): { kind: "none" } | { kind: "left"; days: number } | { kind: "overdue"; days: number } {
  if (!date || finished) return { kind: "none" };
  const days = differenceInCalendarDays(isoDateToLocal(date), isoDateToLocal(today));
  return days < 0 ? { kind: "overdue", days: -days } : { kind: "left", days };
}

export type CopyTask = {
  id: string;
  parent_task_id: string | null;
  title: string;
  description: string | null;
  status: string;
  position: number;
  assignee_id?: string | null;
};

export type CopiedTask = {
  /** The task it copies, so its children find it. */
  sourceId: string;
  parentSourceId: string | null;
  title: string;
  description: string | null;
  assigneeId: string | null;
  position: number;
};

/**
 * The unfinished tasks of last week, parents before children, for "copy
 * what was not done": every open task with its open subtasks (an open task
 * never sits under a done one, the database reopens a done parent). Due
 * dates stay behind: the new week sets its own.
 */
export function unfinishedToCopy(tasks: readonly CopyTask[]): CopiedTask[] {
  const open = tasks.filter((task) => task.status !== "done");
  const ids = new Set(open.map((task) => task.id));
  const byParent = new Map<string | null, CopyTask[]>();
  for (const task of open) {
    const parent = task.parent_task_id && ids.has(task.parent_task_id) ? task.parent_task_id : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), task]);
  }
  const out: CopiedTask[] = [];
  const visit = (parent: string | null) => {
    const children = (byParent.get(parent) ?? []).sort((a, b) => a.position - b.position);
    children.forEach((task, index) => {
      out.push({
        sourceId: task.id,
        parentSourceId: parent,
        title: task.title,
        description: task.description,
        assigneeId: task.assignee_id ?? null,
        position: index,
      });
      visit(task.id);
    });
  };
  visit(null);
  return out;
}

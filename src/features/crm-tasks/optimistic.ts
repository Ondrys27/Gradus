import type { CrmTask } from "./types";

/**
 * A change of one task applied to whatever the cache holds of it (35.1): the
 * open list, a page of done ones, a deal's or contact's tasks, the calendar
 * and the task itself. The screens show it at once; the read that follows
 * the save brings the database's own truth (who finished it, when), and a
 * failed save puts the cache back.
 */
export type TaskChange =
  | { kind: "complete"; id: string; note: string; at: string; by: string }
  | { kind: "reopen"; id: string }
  | { kind: "delete"; id: string };

function isTask(value: unknown): value is CrmTask {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { id?: unknown }).id === "string" &&
    typeof (value as { status?: unknown }).status === "string" &&
    "due_at" in value
  );
}

function patched(task: CrmTask, change: TaskChange): CrmTask {
  if (change.kind === "complete") {
    const note = change.note.trim();
    return { ...task, status: "done", completed_at: change.at, completed_by: change.by, completion_note: note || null };
  }
  return { ...task, status: "open", completed_at: null, completed_by: null, completion_note: null };
}

function applyToList(list: CrmTask[], change: TaskChange): CrmTask[] {
  if (!list.some((task) => task.id === change.id)) return list;
  if (change.kind === "delete") return list.filter((task) => task.id !== change.id);
  return list.map((task) => (task.id === change.id ? patched(task, change) : task));
}

/** The cached value with the change applied; anything not holding tasks comes back as it was. */
export function applyTaskChange(data: unknown, change: TaskChange): unknown {
  if (Array.isArray(data)) {
    return data.length > 0 && data.every(isTask) ? applyToList(data, change) : data;
  }
  if (isTask(data)) {
    if (data.id !== change.id) return data;
    return change.kind === "delete" ? null : patched(data, change);
  }
  if (data && typeof data === "object" && Array.isArray((data as { rows?: unknown }).rows)) {
    const page = data as { rows: unknown[]; total?: number };
    if (!page.rows.every(isTask)) return data;
    const rows = applyToList(page.rows as CrmTask[], change);
    if (rows === page.rows) return data;
    const total = typeof page.total === "number" && change.kind === "delete" ? page.total - 1 : page.total;
    return { ...page, rows, total };
  }
  return data;
}

import type { TaskKind } from "./types";

/**
 * What a person hears about tasks (34.2) and how the e-mails of it go out.
 * The bell gets every notification; the e-mail follows the person's choice
 * per category (Settings → Notifications): mentions at once by default, the
 * rest in the morning digest (the e-mail limit, docs/emaily.md). Pure, so the
 * rules have tests; the server only reads and sends.
 */

export const TASK_NOTIFICATION_KINDS = [
  "task_assigned",
  "task_comment",
  "task_mention",
  "task_due_changed",
  "task_due_soon",
  "task_overdue",
  "task_review",
  "task_review_resolved",
  "task_unblocked",
  "task_blocked",
] as const;
export type TaskNotificationKind = (typeof TASK_NOTIFICATION_KINDS)[number];

export function isTaskNotificationKind(value: unknown): value is TaskNotificationKind {
  return (
    typeof value === "string" && (TASK_NOTIFICATION_KINDS as readonly string[]).includes(value)
  );
}

export const EMAIL_MODES = ["instant", "digest", "off"] as const;
export type EmailMode = (typeof EMAIL_MODES)[number];
export function emailModeOf(value: unknown, fallback: EmailMode): EmailMode {
  return typeof value === "string" && (EMAIL_MODES as readonly string[]).includes(value)
    ? (value as EmailMode)
    : fallback;
}

export type EmailPrefs = { mentions: EmailMode; other: EmailMode };
export const DEFAULT_EMAIL_PREFS: EmailPrefs = { mentions: "instant", other: "digest" };

export type TaskCategory = "mentions" | "other";
export function categoryOf(kind: TaskNotificationKind): TaskCategory {
  return kind === "task_mention" ? "mentions" : "other";
}

/** More steps on one task within this many minutes make one e-mail. */
export const EMAIL_WINDOW_MINUTES = 10;

export type PendingNotification = {
  id: string;
  user_id: string;
  kind: TaskNotificationKind;
  task_kind: TaskKind;
  task_id: string;
  actor_id: string | null;
  space_id: string | null;
  created_at: string;
};

export function taskKey(row: Pick<PendingNotification, "task_kind" | "task_id">): string {
  return `${row.task_kind}:${row.task_id}`;
}

/**
 * Right after a step: what goes at once (grouped by task, each group claimed
 * on its own so the 10 minutes hold per task), what waits for the morning
 * digest, and what nobody will e-mail (the person turned it off).
 */
export function planInstant(
  rows: readonly PendingNotification[],
  prefs: EmailPrefs,
): { instant: Map<string, string[]>; skip: string[] } {
  const instant = new Map<string, string[]>();
  const skip: string[] = [];
  for (const row of rows) {
    const mode = prefs[categoryOf(row.kind)];
    if (mode === "off") skip.push(row.id);
    else if (mode === "instant") {
      const key = taskKey(row);
      instant.set(key, [...(instant.get(key) ?? []), row.id]);
    }
  }
  return { instant, skip };
}

/**
 * The morning: everything still waiting, except what the person turned off.
 * An instant e-mail that waited out its 10 minutes without another step
 * comes along too, so nothing is lost.
 */
export function planDigest(
  rows: readonly PendingNotification[],
  prefs: EmailPrefs,
): { send: string[]; skip: string[] } {
  const send: string[] = [];
  const skip: string[] = [];
  for (const row of rows) {
    if (prefs[categoryOf(row.kind)] === "off") skip.push(row.id);
    else send.push(row.id);
  }
  return { send, skip };
}

/** One line of an e-mail: what happened to one task, with who and how many times. */
export type EmailLine = {
  kind: TaskNotificationKind;
  taskTitle: string | null;
  actorName: string | null;
  count: number;
  taskKind: TaskKind;
  taskId: string;
  spaceId: string | null;
};

/** The order of lines: what asks for the reader first. */
const WEIGHT: Record<TaskNotificationKind, number> = {
  task_mention: 0,
  task_review: 1,
  task_unblocked: 2,
  task_assigned: 3,
  task_overdue: 4,
  task_due_soon: 5,
  task_comment: 6,
  task_due_changed: 7,
  task_review_resolved: 8,
  task_blocked: 9,
};

/** Notifications as e-mail lines: one per task and kind, the latest actor named. */
export function emailLines(
  rows: readonly PendingNotification[],
  titleOf: (row: PendingNotification) => string | null,
  nameOf: (row: PendingNotification) => string | null,
): EmailLine[] {
  const lines = new Map<string, EmailLine>();
  for (const row of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const key = `${taskKey(row)}:${row.kind}`;
    const current = lines.get(key);
    lines.set(key, {
      kind: row.kind,
      taskTitle: titleOf(row) ?? current?.taskTitle ?? null,
      actorName: nameOf(row) ?? current?.actorName ?? null,
      count: (current?.count ?? 0) + 1,
      taskKind: row.task_kind,
      taskId: row.task_id,
      spaceId: row.space_id,
    });
  }
  return [...lines.values()].sort(
    (a, b) =>
      WEIGHT[a.kind] - WEIGHT[b.kind] || (a.taskTitle ?? "").localeCompare(b.taskTitle ?? ""),
  );
}

/**
 * Where a task opens in the app, for the bell, the e-mails and the
 * connector: the Tasks section, which every member of a company has, opens
 * its detail with the thread (a task of a milestone with "Open in the
 * milestone" for who may).
 */
export function taskPath(kind: TaskKind, id: string): string {
  const param = kind === "crm" ? "task" : kind === "owner" ? "ownerTask" : "milestoneTask";
  return `/app/ukoly-crm?${param}=${encodeURIComponent(id)}`;
}

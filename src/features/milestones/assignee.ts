/**
 * Who works on a task of a milestone (34.1), without React: finding the
 * person from what Grady, the connector or the quick add was given (an id,
 * "me", "@name" or a name, an e-mail), what a new subtask inherits, and the
 * "Mine / by person" filter of a milestone. The database decides who may be
 * an assignee (tasks_assignee_guard: a member of the space); this only
 * shapes the input and the screen the same way. Vitest in assignee.test.ts.
 */

/** A member of the space as active_members() lists them. */
export type AssigneeCandidate = {
  userId: string;
  workerId: string | null;
  name: string;
  username: string | null;
};

export type AssigneeRef =
  | { kind: "nobody" }
  | { kind: "user"; userId: string }
  | { kind: "email"; email: string };

export type AssigneeError = "assigneeNotFound" | "assigneeAmbiguous";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Words for "the person asking" in both languages. */
const ME = new Set(["me", "myself", "self", "ja", "mne", "mi", "sobe"]);
const NOBODY = new Set(["nobody", "none", "nikdo", "nikoho", "-"]);

/** Lower case, without diacritics and the leading "@". */
export function normalizePersonName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * The person a reference means: an account or worker id of a member, "me",
 * "@username", a whole name or a first name that only one member has, or an
 * e-mail (looked up by the caller, space_member_by_email). `null` / "" is
 * nobody.
 */
export function resolveAssignee(
  ref: string | null | undefined,
  members: readonly AssigneeCandidate[],
  me: string,
): { ok: true; ref: AssigneeRef } | { ok: false; error: AssigneeError } {
  const raw = (ref ?? "").trim();
  if (!raw) return { ok: true, ref: { kind: "nobody" } };
  const key = normalizePersonName(raw);
  if (NOBODY.has(key)) return { ok: true, ref: { kind: "nobody" } };
  if (ME.has(key)) return { ok: true, ref: { kind: "user", userId: me } };
  if (UUID.test(raw)) {
    const member = members.find((m) => m.userId === raw || m.workerId === raw);
    return member
      ? { ok: true, ref: { kind: "user", userId: member.userId } }
      : { ok: false, error: "assigneeNotFound" };
  }
  if (!raw.startsWith("@") && EMAIL.test(raw)) return { ok: true, ref: { kind: "email", email: raw } };

  const pick = (found: readonly AssigneeCandidate[]) =>
    found.length === 1
      ? ({ ok: true, ref: { kind: "user", userId: found[0].userId } } as const)
      : null;
  const byUsername = members.filter((m) => m.username && normalizePersonName(m.username) === key);
  const byName = members.filter((m) => normalizePersonName(m.name) === key);
  const byFirst = members.filter((m) => normalizePersonName(m.name).split(" ")[0] === key);
  const byStart = members.filter((m) => normalizePersonName(m.name).startsWith(key));
  for (const found of [byUsername, byName, byFirst, byStart]) {
    const one = pick(found);
    if (one) return one;
    if (found.length > 1) return { ok: false, error: "assigneeAmbiguous" };
  }
  return { ok: false, error: "assigneeNotFound" };
}

/** A new subtask works for whoever works on its parent, unless it is given someone. */
export function inheritedAssignee(
  tasks: readonly { id: string; assignee_id?: string | null }[],
  parentId: string | null,
): string | null {
  if (!parentId) return null;
  return tasks.find((task) => task.id === parentId)?.assignee_id ?? null;
}

// ---------------------------------------------------------------------------
// "Mine / by person" in a milestone
// ---------------------------------------------------------------------------

export type AssigneeFilter =
  | { kind: "all" }
  | { kind: "mine" }
  | { kind: "nobody" }
  | { kind: "person"; userId: string };

/** "?who=me", "?who=none", "?who=<account id>"; anything else is everyone. */
export function parseAssigneeFilter(params: { get(name: string): string | null }): AssigneeFilter {
  const value = params.get("who");
  if (value === "me") return { kind: "mine" };
  if (value === "none") return { kind: "nobody" };
  if (value && UUID.test(value)) return { kind: "person", userId: value };
  return { kind: "all" };
}

export function assigneeFilterValue(filter: AssigneeFilter): string | null {
  if (filter.kind === "mine") return "me";
  if (filter.kind === "nobody") return "none";
  if (filter.kind === "person") return filter.userId;
  return null;
}

type FilterTask = { id: string; parent_task_id: string | null; assignee_id?: string | null };

/**
 * The tasks a filter keeps: those of the person, with the tasks above them so
 * the tree keeps its shape (those are shown dimmed: `context`). Everyone =
 * everything, nothing dimmed.
 */
export function filterByAssignee<T extends FilterTask>(
  tasks: readonly T[],
  filter: AssigneeFilter,
  me: string,
): { tasks: T[]; context: ReadonlySet<string> } {
  if (filter.kind === "all") return { tasks: [...tasks], context: new Set() };
  const wanted =
    filter.kind === "mine" ? me : filter.kind === "person" ? filter.userId : null;
  const matches = new Set(
    tasks.filter((task) => (task.assignee_id ?? null) === wanted).map((task) => task.id),
  );
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const context = new Set<string>();
  for (const id of matches) {
    let parent = byId.get(id)?.parent_task_id ?? null;
    while (parent && !matches.has(parent) && !context.has(parent)) {
      context.add(parent);
      parent = byId.get(parent)?.parent_task_id ?? null;
    }
  }
  return {
    tasks: tasks.filter((task) => matches.has(task.id) || context.has(task.id)),
    context,
  };
}

/** How many tasks each person has (open ones), for the filter's choices. */
export function openTasksByAssignee(
  tasks: readonly { assignee_id?: string | null; status: string }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (!task.assignee_id || task.status === "done") continue;
    counts.set(task.assignee_id, (counts.get(task.assignee_id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Whether the milestone shows "All · Mine · Nobody's" and choosing several
 * tasks: only when there is someone else to give a task to or whose task it
 * is. Alone in the company everything is one's own, so the bar is only noise;
 * a filter already in the address keeps it, so it can be turned off again.
 */
export function showsTeamBar(
  tasks: readonly { assignee_id?: string | null }[],
  filter: AssigneeFilter,
  me: string,
  otherMembers: number,
): boolean {
  if (filter.kind !== "all") return true;
  if (otherMembers > 0) return true;
  return tasks.some((task) => task.assignee_id != null && task.assignee_id !== me);
}

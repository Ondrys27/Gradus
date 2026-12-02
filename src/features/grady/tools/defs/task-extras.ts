import type { Db } from "@/lib/ops";
import { linkKind } from "@/features/task-collab/links";
import { openReviewCount, resolveAllComments } from "@/features/task-collab/ops";
import type { RelayKind, TaskKind, TaskRef } from "@/features/task-collab/types";
import { ToolError, type ToolContext } from "../types";
import { ops } from "./shared";

/**
 * What the lists of tasks of the connector add to every task (34.2): the
 * number of comments and of those to work on, its links, the tasks it waits
 * for, and where it came from. Read with the user's own client.
 */
export async function taskExtras(
  db: Db,
  kind: TaskKind,
  ids: readonly string[],
): Promise<
  Map<
    string,
    {
      comments: number;
      toWorkOn: number;
      files: number;
      links: { url: string; title: string | null; kind: string }[];
      blockedBy: { kind: RelayKind; id: string; title: string | null; done: boolean }[];
    }
  >
> {
  const out = new Map<string, ReturnType<typeof empty>>();
  const empty = () => ({
    comments: 0,
    toWorkOn: 0,
    files: 0,
    links: [] as { url: string; title: string | null; kind: string }[],
    blockedBy: [] as { kind: RelayKind; id: string; title: string | null; done: boolean }[],
  });
  const list = [...new Set(ids)].slice(0, 200);
  if (!list.length) return out;
  for (const id of list) out.set(id, empty());
  const [badges, links, deps] = await Promise.all([
    db.rpc("task_badges", { _kind: kind, _ids: list }),
    db
      .from("task_links")
      .select("task_id, url, title")
      .eq("task_kind", kind)
      .in("task_id", list)
      .limit(500),
    kind === "owner"
      ? Promise.resolve({ data: [], error: null })
      : db
          .from("task_dependencies")
          .select("blocked_id, blocker_kind, blocker_id")
          .eq("blocked_kind", kind)
          .in("blocked_id", list)
          .limit(500),
  ]);
  // Before the migration the layer is missing: the tasks come without extras.
  if (badges.error) return out;
  for (const row of badges.data ?? []) {
    const item = out.get(row.task_id);
    if (!item) continue;
    item.comments = row.comments ?? 0;
    item.toWorkOn = row.open_reviews ?? 0;
    item.files = row.files ?? 0;
  }
  for (const row of links.data ?? []) {
    const item = out.get(row.task_id);
    if (item && item.links.length < 10)
      item.links.push({ url: row.url, title: row.title, kind: linkKind(row.url) });
  }
  const blockers = (deps.data ?? []) as {
    blocked_id: string;
    blocker_kind: RelayKind;
    blocker_id: string;
  }[];
  if (blockers.length) {
    const milestoneIds = blockers
      .filter((b) => b.blocker_kind === "milestone")
      .map((b) => b.blocker_id);
    const crmIds = blockers.filter((b) => b.blocker_kind === "crm").map((b) => b.blocker_id);
    const [a, b] = await Promise.all([
      milestoneIds.length
        ? db.from("tasks").select("id, title, status").in("id", milestoneIds)
        : Promise.resolve({ data: [] as { id: string; title: string; status: string }[] }),
      crmIds.length
        ? db.from("crm_tasks").select("id, title, status").in("id", crmIds)
        : Promise.resolve({ data: [] as { id: string; title: string; status: string }[] }),
    ]);
    const rows = new Map([...(a.data ?? []), ...(b.data ?? [])].map((row) => [row.id, row]));
    for (const dep of blockers) {
      const row = rows.get(dep.blocker_id);
      out.get(dep.blocked_id)?.blockedBy.push({
        kind: dep.blocker_kind,
        id: dep.blocker_id,
        title: row?.title ?? null,
        done: row?.status === "done",
      });
    }
  }
  return out;
}

/**
 * Before a task is ticked off through Grady or a connector: a comment that
 * still asks for work stops it unless the user said they are handled
 * (`reviewsHandled`), which then resolves them.
 */
export async function checkReviews(
  ctx: ToolContext,
  task: TaskRef,
  handled: boolean | undefined,
): Promise<void> {
  const open = await openReviewCount(ctx.db, task).catch(() => 0);
  if (open === 0) return;
  if (!handled) {
    throw new ToolError(
      "openComments",
      `${open} comment(s) on the task still ask for work. Ask the user whether they are handled; if yes, call again with reviewsHandled true.`,
    );
  }
  await resolveAllComments(ops(ctx), task);
}

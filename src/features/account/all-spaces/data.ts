import type { SupabaseClient } from "@supabase/supabase-js";
import { CRM_TASK_COLUMNS, type CrmTask, type ListItem } from "@/features/crm-tasks/types";
import type { AssignedMilestoneTask } from "@/features/milestones/assigned-queries";
import { WORKER_TASK_COLUMNS, type WorkerTask } from "@/features/workers/types";
import type { Database } from "@/types/database";
import { SPACE_HEADER } from "../space-cookie";
import type { AllSpacesEvent, SpaceEvent, SpaceTask } from "./logic";

/**
 * The reads of "All companies" (36.6), for the browser and for Grady alike:
 * one company at a time, always with the user's own client (never the admin
 * one), filtered by the company's id and sent with that company as the space
 * header, so each read runs with the rights the person has there (RLS by the
 * row's company; functions that read the active space see this one). What a
 * company does not let the person see never comes back.
 */

type Db = SupabaseClient<Database>;

/** Bounds per company; the views show what is to be done, not history. */
export const SPACE_TASK_LIMIT = 200;
export const SPACE_EVENT_LIMIT = 300;

export const ALL_SPACES_EVENT_COLUMNS =
  "id, title, kind, starts_at, ends_at, all_day, source, deal_id, is_demo";

/** The company a read is about: what it may see is decided by membership, as everywhere. */
export type SpaceRef = { spaceId: string; role: "owner" | "worker"; workerId: string | null };

/**
 * The person's open tasks in one company: sales tasks given to them, tasks
 * of active milestones given to them and, as a worker, the tasks from the
 * owner (worker_tasks).
 */
export async function loadSpaceTasks(db: Db, space: SpaceRef, userId: string): Promise<SpaceTask[]> {
  const header = space.spaceId;
  const [crm, milestone, owner] = await Promise.all([
    db
      .from("crm_tasks")
      .select(CRM_TASK_COLUMNS)
      .eq("user_id", space.spaceId)
      .eq("status", "open")
      .eq("assignee_id", userId)
      .order("due_at")
      .limit(SPACE_TASK_LIMIT)
      .setHeader(SPACE_HEADER, header),
    db
      .from("tasks")
      .select(
        "id, title, description, status, due_date, completed_at, created_at, milestone_id, reward_amount, reward_currency, milestones!inner(title, status)",
      )
      .eq("user_id", space.spaceId)
      .eq("assignee_id", userId)
      .neq("status", "done")
      .eq("milestones.status", "active")
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(SPACE_TASK_LIMIT)
      .setHeader(SPACE_HEADER, header),
    space.role === "worker" && space.workerId
      ? db
          .from("worker_tasks")
          .select(WORKER_TASK_COLUMNS)
          .eq("worker_id", space.workerId)
          .neq("status", "done")
          .order("due_date", { ascending: true, nullsFirst: false })
          .limit(SPACE_TASK_LIMIT)
          .setHeader(SPACE_HEADER, header)
      : null,
  ]);
  if (crm.error) throw crm.error;
  if (milestone.error) throw milestone.error;
  if (owner?.error) throw owner.error;

  const items: ListItem[] = [
    ...(crm.data as CrmTask[]).map((task): ListItem => ({ kind: "crm", key: `crm:${task.id}`, task })),
    ...(milestone.data ?? []).map(({ milestones, ...task }): ListItem => {
      const assigned: AssignedMilestoneTask = { ...task, milestoneTitle: milestones?.title ?? "" };
      return { kind: "milestone", key: `milestone:${task.id}`, task: assigned };
    }),
    ...((owner?.data ?? []) as WorkerTask[]).map(
      (task): ListItem => ({ kind: "owner", key: `owner:${task.id}`, task }),
    ),
  ];
  return items.map((item) => ({ space: space.spaceId, item: { ...item, key: `${space.spaceId}:${item.key}` } }));
}

/** Events of one company overlapping [from, to) as the person may see them there. */
export async function loadSpaceEvents(
  db: Db,
  space: SpaceRef,
  from: string,
  to: string,
): Promise<SpaceEvent[]> {
  const { data, error } = await db
    .from("calendar_events")
    .select(ALL_SPACES_EVENT_COLUMNS)
    .eq("user_id", space.spaceId)
    .lt("starts_at", to)
    .or(`ends_at.gte.${from},starts_at.gte.${from}`)
    .order("starts_at")
    .limit(SPACE_EVENT_LIMIT)
    .setHeader(SPACE_HEADER, space.spaceId);
  if (error) throw error;
  return (data as AllSpacesEvent[]).map((event) => ({ space: space.spaceId, event }));
}

/**
 * Runs one read per company side by side. A company that fails does not
 * take the others down: its rows are missing and its id is in `failed`.
 */
export async function eachSpace<T>(
  spaces: readonly SpaceRef[],
  read: (space: SpaceRef) => Promise<T[]>,
): Promise<{ rows: T[]; failed: string[] }> {
  const results = await Promise.allSettled(spaces.map((space) => read(space)));
  const rows: T[] = [];
  const failed: string[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled") rows.push(...result.value);
    else {
      failed.push(spaces[index].spaceId);
      console.error("[all-spaces] read failed", result.reason);
    }
  });
  return { rows, failed };
}

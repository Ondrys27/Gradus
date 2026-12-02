import type { WorkerTask } from "@/features/workers/types";
import type { TaskTiming } from "./logic";
import type { CrmTask, ListItem } from "./types";

/** What the grouping and ordering need of a sales task. */
export function crmTiming(
  task: Pick<CrmTask, "id" | "status" | "due_at" | "created_at" | "completed_at">,
): TaskTiming {
  return {
    id: task.id,
    done: task.status === "done",
    dueAt: task.due_at,
    dueDay: null,
    createdAt: task.created_at,
    completedAt: task.completed_at,
  };
}

/** A task from the owner: a due day without a time. */
export function ownerTiming(task: WorkerTask): TaskTiming {
  return {
    id: task.id,
    done: task.status === "done",
    dueAt: null,
    dueDay: task.due_date,
    createdAt: task.created_at,
    completedAt: task.completed_at,
  };
}

/** A milestone task: a due day without a time, like a task from the owner. */
export function milestoneTiming(task: {
  id: string;
  status: string;
  due_date: string | null;
  created_at: string;
  completed_at: string | null;
}): TaskTiming {
  return {
    id: task.id,
    done: task.status === "done",
    dueAt: null,
    dueDay: task.due_date,
    createdAt: task.created_at,
    completedAt: task.completed_at,
  };
}

export function itemTiming(item: ListItem): TaskTiming {
  if (item.kind === "crm") return crmTiming(item.task);
  if (item.kind === "milestone") return milestoneTiming(item.task);
  return ownerTiming(item.task);
}

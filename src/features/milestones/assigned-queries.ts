"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invalidateTaskRelays } from "@/features/task-collab/invalidate";
import { useSession } from "@/features/account/queries";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { clientOps } from "@/lib/ops-client";
import { createClient } from "@/lib/supabase/client";
import { setTaskStatus } from "./ops";
import { milestoneKeys } from "./queries";

/**
 * Tasks of milestones given to the signed-in account (34.1), for the Tasks
 * section, its widgets and the calendar: open ones, by due date. RLS lets an
 * assignee read their task even without the Milestones right.
 */

const ASSIGNED_LIMIT = 200;

export type AssignedMilestoneTask = {
  id: string;
  title: string;
  description: string | null;
  status: "todo" | "in_progress" | "done";
  due_date: string | null;
  completed_at: string | null;
  created_at: string;
  milestone_id: string;
  milestoneTitle: string;
  reward_amount: number | null;
  reward_currency: string | null;
};

export const assignedKeys = {
  open: (userId: string, space: string) => ["milestones", userId, "assigned", space] as const,
};

export function useAssignedMilestoneTasks(enabled = true) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: assignedKeys.open(user.id, workspaceId),
    enabled,
    queryFn: async (): Promise<AssignedMilestoneTask[]> => {
      const { data, error } = await createClient()
        .from("tasks")
        .select(
          "id, title, description, status, due_date, completed_at, created_at, milestone_id, reward_amount, reward_currency, milestones!inner(title, status)",
        )
        .eq("user_id", workspaceId)
        .eq("assignee_id", user.id)
        .neq("status", "done")
        .eq("milestones.status", "active")
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(ASSIGNED_LIMIT);
      if (error) throw error;
      return data.map(({ milestones, ...task }) => ({
        ...task,
        milestoneTitle: milestones?.title ?? "",
      }));
    },
  });
}

/** Ticks or unticks one's own milestone task from outside its milestone (the Tasks section). */
export function useToggleAssignedTask() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  const key = assignedKeys.open(user.id, workspaceId);
  return useMutation({
    mutationFn: async ({ task, done }: { task: AssignedMilestoneTask; done: boolean }) =>
      setTaskStatus(clientOps(), {
        id: task.id,
        status: done ? "done" : "todo",
        previous: task.status,
        depth: 0,
        where: "dashboard",
      }),
    onMutate: async ({ task, done }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<AssignedMilestoneTask[]>(key);
      queryClient.setQueryData<AssignedMilestoneTask[]>(key, (list) =>
        (list ?? []).map((item) =>
          item.id === task.id ? { ...item, status: done ? "done" : "todo" } : item,
        ),
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: milestoneKeys.all(user.id) });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      invalidateTaskRelays(queryClient);
    },
  });
}

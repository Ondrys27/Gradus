"use client";

import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { clientOps } from "@/lib/ops-client";
import { createClient } from "@/lib/supabase/client";
import { scheduleTaskEmails } from "./dispatch-client";
import {
  addComment,
  addFile,
  addLink,
  deleteComment,
  editComment,
  removeDependency,
  removeFile,
  removeLink,
  resolveAllComments,
  resolveComment,
  setDependency,
} from "./ops";
import {
  ATTACHMENT_COLUMNS,
  COMMENT_COLUMNS,
  DEPENDENCY_COLUMNS,
  EMPTY_BADGE,
  LINK_COLUMNS,
  isRelayKind,
  type RelayKind,
  type TaskAttachment,
  type TaskBadge,
  type TaskComment,
  type TaskDependency,
  type TaskKind,
  type TaskLink,
  type TaskRef,
} from "./types";

/**
 * The thread, files, links and relays of one task, and the badges of a list
 * (34.2). Read with the signed-in user's client: what row level security
 * shows is what there is.
 */

export const taskCollabKeys = {
  all: ["task-collab"] as const,
  thread: (kind: TaskKind, id: string) => ["task-collab", "thread", kind, id] as const,
  badges: (kind: TaskKind, ids: string) => ["task-collab", "badges", kind, ids] as const,
  viewers: (kind: TaskKind, id: string) => ["task-collab", "viewers", kind, id] as const,
  unblocked: (userId: string, space: string) =>
    ["task-collab", "unblocked", userId, space] as const,
  picker: (space: string, query: string) => ["task-collab", "picker", space, query] as const,
};

/** A task on the other end of a relay, as far as the reader sees it. */
export type RelayTask = {
  dependencyId: string;
  kind: RelayKind;
  id: string;
  /** Null when the reader does not see that task. */
  title: string | null;
  assigneeId: string | null;
  done: boolean;
  milestoneId: string | null;
};

export type TaskThread = {
  comments: TaskComment[];
  links: TaskLink[];
  files: TaskAttachment[];
  /** "Waits for": tasks that must be done first. */
  blockers: RelayTask[];
  /** "When done, opens": tasks that wait for this one. */
  unlocks: RelayTask[];
};

const THREAD_LIMIT = 200;

async function relayTasks(
  pairs: { dependencyId: string; kind: RelayKind; id: string }[],
): Promise<RelayTask[]> {
  if (!pairs.length) return [];
  const supabase = createClient();
  const milestoneIds = pairs.filter((pair) => pair.kind === "milestone").map((pair) => pair.id);
  const crmIds = pairs.filter((pair) => pair.kind === "crm").map((pair) => pair.id);
  const [milestone, crm] = await Promise.all([
    milestoneIds.length
      ? supabase
          .from("tasks")
          .select("id, title, status, assignee_id, milestone_id")
          .in("id", milestoneIds)
      : Promise.resolve({ data: [], error: null }),
    crmIds.length
      ? supabase.from("crm_tasks").select("id, title, status, assignee_id").in("id", crmIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (milestone.error) throw milestone.error;
  if (crm.error) throw crm.error;
  return pairs.map((pair) => {
    const row =
      pair.kind === "milestone"
        ? (milestone.data ?? []).find((task) => task.id === pair.id)
        : (crm.data ?? []).find((task) => task.id === pair.id);
    return {
      ...pair,
      title: row?.title ?? null,
      assigneeId: row?.assignee_id ?? null,
      done: row?.status === "done",
      milestoneId: row && "milestone_id" in row ? (row.milestone_id as string) : null,
    };
  });
}

export async function fetchThread(task: TaskRef): Promise<TaskThread> {
  const supabase = createClient();
  const [comments, links, files, blockers, unlocks] = await Promise.all([
    supabase
      .from("task_comments")
      .select(COMMENT_COLUMNS)
      .eq("task_kind", task.kind)
      .eq("task_id", task.id)
      .order("created_at", { ascending: true })
      .limit(THREAD_LIMIT),
    supabase
      .from("task_links")
      .select(LINK_COLUMNS)
      .eq("task_kind", task.kind)
      .eq("task_id", task.id)
      .order("created_at", { ascending: true })
      .limit(THREAD_LIMIT),
    supabase
      .from("task_attachments")
      .select(ATTACHMENT_COLUMNS)
      .eq("task_kind", task.kind)
      .eq("task_id", task.id)
      .order("created_at", { ascending: true })
      .limit(THREAD_LIMIT),
    isRelayKind(task.kind)
      ? supabase
          .from("task_dependencies")
          .select(DEPENDENCY_COLUMNS)
          .eq("blocked_kind", task.kind)
          .eq("blocked_id", task.id)
          .limit(50)
      : Promise.resolve({ data: [], error: null }),
    isRelayKind(task.kind)
      ? supabase
          .from("task_dependencies")
          .select(DEPENDENCY_COLUMNS)
          .eq("blocker_kind", task.kind)
          .eq("blocker_id", task.id)
          .limit(50)
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const result of [comments, links, files, blockers, unlocks]) {
    if (result.error) throw result.error;
  }
  const blockerRows = (blockers.data ?? []) as TaskDependency[];
  const unlockRows = (unlocks.data ?? []) as TaskDependency[];
  const [blockerTasks, unlockTasks] = await Promise.all([
    relayTasks(
      blockerRows.map((row) => ({
        dependencyId: row.id,
        kind: row.blocker_kind,
        id: row.blocker_id,
      })),
    ),
    relayTasks(
      unlockRows.map((row) => ({
        dependencyId: row.id,
        kind: row.blocked_kind,
        id: row.blocked_id,
      })),
    ),
  ]);
  return {
    comments: (comments.data ?? []) as TaskComment[],
    links: (links.data ?? []) as TaskLink[],
    files: (files.data ?? []) as TaskAttachment[],
    blockers: blockerTasks,
    unlocks: unlockTasks,
  };
}

export function useTaskThread(task: TaskRef | null) {
  return useQuery({
    queryKey: task ? taskCollabKeys.thread(task.kind, task.id) : ["task-collab", "none"],
    enabled: Boolean(task),
    staleTime: 15_000,
    refetchInterval: 60_000,
    queryFn: () => fetchThread(task!),
  });
}

/** Marks the task seen when its thread is open (and again when it changes). */
export function useMarkSeen(task: TaskRef | null, version: number) {
  const queryClient = useQueryClient();
  const kind = task?.kind;
  const id = task?.id;
  useEffect(() => {
    if (!kind || !id) return;
    let cancelled = false;
    void createClient()
      .rpc("task_mark_seen", { _kind: kind, _id: id })
      .then(({ error }) => {
        if (!error && !cancelled) {
          void queryClient.invalidateQueries({ queryKey: ["task-collab", "badges", kind] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [kind, id, version, queryClient]);
}

/** The people of the company who see a task: whom a mention may reach. */
export function useTaskViewers(task: TaskRef | null) {
  return useQuery({
    queryKey: task ? taskCollabKeys.viewers(task.kind, task.id) : ["task-collab", "viewers-none"],
    enabled: Boolean(task),
    staleTime: 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await createClient().rpc("task_viewers", {
        _kind: task!.kind,
        _id: task!.id,
      });
      if (error) throw error;
      return (data ?? []) as string[];
    },
  });
}

/** The badges of the tasks of a list, by id; nothing is read for an empty list. */
export function useTaskBadges(kind: TaskKind, ids: readonly string[]) {
  const key = useMemo(() => [...new Set(ids)].sort().join(","), [ids]);
  const query = useQuery({
    queryKey: taskCollabKeys.badges(kind, key),
    enabled: key.length > 0,
    staleTime: 30_000,
    refetchInterval: 120_000,
    queryFn: async (): Promise<Map<string, TaskBadge>> => {
      const { data, error } = await createClient().rpc("task_badges", {
        _kind: kind,
        _ids: key.split(",").slice(0, 500),
      });
      if (error) throw error;
      return new Map(
        (data ?? []).map((row) => [
          row.task_id,
          {
            comments: row.comments ?? 0,
            unread: row.unread ?? 0,
            openReviews: row.open_reviews ?? 0,
            files: row.files ?? 0,
            links: row.links ?? 0,
            blockersOpen: row.blockers_open ?? 0,
            blocker:
              row.blocker_id && isRelayKind(row.blocker_kind)
                ? {
                    kind: row.blocker_kind,
                    id: row.blocker_id,
                    title: row.blocker_title ?? null,
                    assignee: row.blocker_assignee ?? null,
                  }
                : null,
          },
        ]),
      );
    },
  });
  return {
    ...query,
    badgeOf: (id: string): TaskBadge => query.data?.get(id) ?? EMPTY_BADGE,
  };
}

/** The relays between tasks of one list (the arrows of a map): only pairs both in the list. */
export function useRelaysAmong(kind: RelayKind, ids: readonly string[]) {
  const key = useMemo(() => [...new Set(ids)].sort().join(","), [ids]);
  const query = useQuery({
    queryKey: ["task-collab", "relays", kind, key],
    enabled: key.length > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const list = key.split(",").slice(0, 500);
      const { data, error } = await createClient()
        .from("task_dependencies")
        .select(DEPENDENCY_COLUMNS)
        .eq("blocked_kind", kind)
        .eq("blocker_kind", kind)
        .in("blocked_id", list)
        .limit(1000);
      if (error) throw error;
      const inList = new Set(list);
      return ((data ?? []) as TaskDependency[])
        .filter((row) => inList.has(row.blocker_id))
        .map((row) => ({ from: row.blocker_id, to: row.blocked_id }));
    },
  });
  return { ...query, links: query.data ?? EMPTY_LINKS };
}
const EMPTY_LINKS: { from: string; to: string }[] = [];

/** Tasks of the signed-in account whose last blocker was ticked off since `since` (Today). */
export function useUnblockedTasks(since: string) {
  const { user } = useSession();
  const space = useWorkspaceId();
  return useQuery({
    queryKey: [...taskCollabKeys.unblocked(user.id, space), since],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().rpc("task_unblocked_for_me", {
        _space: space,
        _since: since,
      });
      if (error) throw error;
      return (data ?? []).filter((row) => isRelayKind(row.task_kind));
    },
  });
}

/** Tasks of the space a relay may point at, by title (open ones first). */
export function useRelayCandidates(query: string, enabled: boolean) {
  const space = useWorkspaceId();
  const text = query.trim();
  return useQuery({
    queryKey: taskCollabKeys.picker(space, text),
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const supabase = createClient();
      const pattern = `%${text.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      let milestone = supabase
        .from("tasks")
        .select("id, title, status, assignee_id, milestone_id, milestones!inner(title, status)")
        .eq("user_id", space)
        .eq("milestones.status", "active")
        .neq("status", "done")
        .order("position", { ascending: true })
        .limit(30);
      let crm = supabase
        .from("crm_tasks")
        .select("id, title, status, assignee_id")
        .eq("user_id", space)
        .eq("status", "open")
        .order("due_at", { ascending: true })
        .limit(20);
      if (text) {
        milestone = milestone.ilike("title", pattern);
        crm = crm.ilike("title", pattern);
      }
      const [a, b] = await Promise.all([milestone, crm]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      return [
        ...(a.data ?? []).map((row) => ({
          kind: "milestone" as const,
          id: row.id,
          title: row.title,
          assigneeId: row.assignee_id,
          group: (row.milestones as { title?: string } | null)?.title ?? null,
        })),
        ...(b.data ?? []).map((row) => ({
          kind: "crm" as const,
          id: row.id,
          title: row.title,
          assigneeId: row.assignee_id,
          group: null,
        })),
      ];
    },
  });
}

/** Every change of a task's layer refreshes its thread, the badges and the waiting e-mails. */
function useAfter(task: TaskRef | null) {
  const queryClient = useQueryClient();
  return () => {
    if (task)
      void queryClient.invalidateQueries({ queryKey: taskCollabKeys.thread(task.kind, task.id) });
    void queryClient.invalidateQueries({ queryKey: ["task-collab", "badges"] });
    void queryClient.invalidateQueries({ queryKey: ["task-collab", "unblocked"] });
    void queryClient.invalidateQueries({ queryKey: ["task-collab", "relays"] });
    scheduleTaskEmails();
  };
}

export function useAddComment(task: TaskRef) {
  const after = useAfter(task);
  return useMutation({
    mutationFn: (input: { body: string; needsAction: boolean }) =>
      addComment(clientOps(), { task, body: input.body, needsAction: input.needsAction }),
    onSettled: after,
  });
}

export function useEditComment(task: TaskRef) {
  const after = useAfter(task);
  return useMutation({
    mutationFn: (input: { id: string; body?: string; needsAction?: boolean }) =>
      editComment(clientOps(), { ...input, kind: task.kind }),
    onSettled: after,
  });
}

export function useDeleteComment(task: TaskRef) {
  const after = useAfter(task);
  return useMutation({
    mutationFn: (id: string) => deleteComment(clientOps(), { id, kind: task.kind }),
    onSettled: after,
  });
}

export function useResolveComment(task: TaskRef) {
  const after = useAfter(task);
  const queryClient = useQueryClient();
  const key = taskCollabKeys.thread(task.kind, task.id);
  return useMutation({
    mutationFn: (input: { id: string; resolved: boolean }) =>
      resolveComment(clientOps(), { ...input, kind: task.kind }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TaskThread>(key);
      if (previous) {
        queryClient.setQueryData<TaskThread>(key, {
          ...previous,
          comments: previous.comments.map((comment) =>
            comment.id === input.id
              ? { ...comment, resolved_at: input.resolved ? new Date().toISOString() : null }
              : comment,
          ),
        });
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: after,
  });
}

export function useResolveAll() {
  const after = useAfter(null);
  return useMutation({
    mutationFn: (task: TaskRef) => resolveAllComments(clientOps(), task),
    onSettled: after,
  });
}

export function useAddLink(task: TaskRef) {
  const after = useAfter(task);
  return useMutation({
    mutationFn: (input: {
      url: string;
      title?: string | null;
      commentId?: string | null;
      how: "button" | "paste";
    }) => addLink(clientOps(), { task, ...input }),
    onSettled: after,
  });
}

export function useRemoveLink(task: TaskRef) {
  const after = useAfter(task);
  return useMutation({
    mutationFn: (id: string) => removeLink(clientOps(), { id, kind: task.kind }),
    onSettled: after,
  });
}

export function useAddFile(task: TaskRef, space: string) {
  const after = useAfter(task);
  return useMutation({
    mutationFn: (input: {
      file: File;
      commentId?: string | null;
      how: "button" | "drop" | "paste";
    }) =>
      addFile(clientOps(), {
        task,
        space,
        file: input.file,
        name: input.file.name || "file",
        type: input.file.type,
        commentId: input.commentId,
        how: input.how,
      }),
    onSettled: after,
  });
}

export function useRemoveFile(task: TaskRef) {
  const after = useAfter(task);
  return useMutation({
    mutationFn: (file: { id: string; path: string }) =>
      removeFile(clientOps(), { id: file.id, path: file.path, kind: task.kind }),
    onSettled: after,
  });
}

export function useSetDependency(task: TaskRef) {
  const after = useAfter(task);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      blocker: { kind: RelayKind; id: string };
      blocked: { kind: RelayKind; id: string };
    }) => setDependency(clientOps(), input),
    onSettled: () => {
      after();
      void queryClient.invalidateQueries({ queryKey: ["task-collab", "thread"] });
    },
  });
}

export function useRemoveDependency(task: TaskRef) {
  const after = useAfter(task);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => removeDependency(clientOps(), id),
    onSettled: () => {
      after();
      void queryClient.invalidateQueries({ queryKey: ["task-collab", "thread"] });
    },
  });
}

/** A short link to a file of a task (60 s), made by the reader's own client. */
export async function taskFileUrl(path: string, download = false): Promise<string | null> {
  const { data, error } = await createClient()
    .storage.from("task-files")
    .createSignedUrl(path, 60, download ? { download: true } : undefined);
  if (error) return null;
  return data?.signedUrl ?? null;
}

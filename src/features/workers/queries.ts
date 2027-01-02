"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { invalidateTaskRelays } from "@/features/task-collab/invalidate";
import { useOwnedSpaceId, useSession, useUserSettings } from "@/features/account/queries";
import type { IsoDate } from "@/lib/format";
import { track } from "@/lib/analytics/client";
import { clientOps } from "@/lib/ops-client";
import { createClient } from "@/lib/supabase/client";
import { saveWorkerGrants, saveWorkerScope } from "./ops";
import {
  FULL_SCOPE,
  sameScope,
  scopeFromRow,
  type AccessValue,
  type DataScope,
} from "./data-scope";
import { useFormatSettings } from "@/lib/use-format-settings";
import {
  GRANT_ROWS_LIMIT,
  grantsFromRows,
  type PermissionGrants,
  type PermissionTemplate,
} from "./permissions-catalog";
import { subscriptionKeys } from "@/features/subscription/queries";
import { accountTargetValue, type InviteTarget } from "./invite-target";
import { PAGE_SIZE, type WorkerInput, type WorkerTaskInput } from "./logic";
import {
  bindWorkerInvite,
  checkInviteAccount,
  lookupInviteAccount,
  renewAccountInvite,
  type FoundAccount,
  type InviteErrorCode,
} from "./server/invites";
import {
  INVITE_COLUMNS,
  WORKER_COLUMNS,
  WORKER_TASK_COLUMNS,
  type EarningStatus,
  type TaskStatus,
  type Worker,
  type WorkerInvite,
  type WorkerMonthStats,
  type WorkerProfile,
  type WorkerTask,
  type WorkSession,
} from "./types";

/** A small team; the list is never paged, only capped. */
const WORKERS_LIMIT = 200;
/** Open tasks are few by nature; done ones are paged. */
const OPEN_TASKS_LIMIT = 200;
const SESSIONS_LIMIT = 20;

export const workerKeys = {
  all: (userId: string) => ["workers", userId] as const,
  list: (userId: string) => ["workers", userId, "list"] as const,
  profiles: (userId: string, ids: string[]) => ["workers", userId, "profiles", ids] as const,
  stats: (userId: string, month: IsoDate) => ["workers", userId, "stats", month] as const,
  detail: (userId: string, workerId: string) => ["workers", userId, "detail", workerId] as const,
  invite: (userId: string, workerId: string) => ["workers", userId, "invite", workerId] as const,
  scope: (userId: string, workerId: string) => ["workers", userId, "scope", workerId] as const,
  permissions: (userId: string, workerId: string) =>
    ["workers", userId, "permissions", workerId] as const,
  tasks: (userId: string, workerId: string) => ["workers", userId, "tasks", workerId] as const,
  doneTasks: (userId: string, workerId: string, page: number) =>
    ["workers", userId, "tasks", workerId, "done", page] as const,
  earnings: (userId: string, workerId: string) =>
    ["workers", userId, "earnings", workerId] as const,
  earningsPage: (userId: string, workerId: string, status: EarningStatus | null, page: number) =>
    ["workers", userId, "earnings", workerId, status, page] as const,
  balance: (userId: string, workerId: string) =>
    ["workers", userId, "earnings", workerId, "balance"] as const,
  payments: (userId: string, workerId: string, page: number) =>
    ["workers", userId, "earnings", workerId, "payments", page] as const,
  sessions: (userId: string, workerId: string) =>
    ["workers", userId, "sessions", workerId] as const,
  timer: (userId: string) => ["workers", userId, "timer"] as const,
};

function invalidateAll(queryClient: QueryClient, userId: string) {
  invalidateTaskRelays(queryClient);
  return queryClient.invalidateQueries({ queryKey: workerKeys.all(userId) });
}

const toNumber = (value: number | string | null | undefined) => Number(value ?? 0);

// ---------------------------------------------------------------------------
// Owner: the team
// ---------------------------------------------------------------------------

export function useWorkers() {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  return useQuery({
    queryKey: workerKeys.list(user.id),
    queryFn: async (): Promise<Worker[]> => {
      const { data, error } = await createClient()
        .from("workers")
        .select(WORKER_COLUMNS)
        .eq("owner_id", owner)
        .order("created_at")
        .limit(WORKERS_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/** Avatars and names of the accounts that accepted an invite. */
export function useWorkerProfiles(accountIds: string[]) {
  const { user } = useSession();
  const ids = [...accountIds].sort();
  return useQuery({
    queryKey: workerKeys.profiles(user.id, ids),
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Map<string, WorkerProfile>> => {
      const { data, error } = await createClient()
        .from("profiles")
        .select("id, avatar_url, display_name")
        .in("id", ids);
      if (error) throw error;
      return new Map(
        data.map((row) => [row.id, { avatarUrl: row.avatar_url, displayName: row.display_name }]),
      );
    },
  });
}

/**
 * The month on every card. Sessions left open past their idle end are closed
 * first, so their hours turn into earnings even if nobody pressed pause.
 */
export function useWorkerMonthStats(monthStart: IsoDate) {
  const { user } = useSession();
  const { timeZone } = useFormatSettings();
  return useQuery({
    queryKey: workerKeys.stats(user.id, monthStart),
    queryFn: async (): Promise<Map<string, WorkerMonthStats>> => {
      const supabase = createClient();
      const settled = await supabase.rpc("settle_idle_work_sessions");
      if (settled.error) throw settled.error;
      const { data, error } = await supabase.rpc("worker_month_stats", {
        _month_start: monthStart,
        _timezone: timeZone,
      });
      if (error) throw error;
      return new Map(
        data.map((row) => [
          row.worker_id,
          {
            workSeconds: row.work_seconds,
            earned: toNumber(row.earned),
            pendingAmount: toNumber(row.pending_amount),
            pendingCount: row.pending_count,
            tasksTotal: row.tasks_total,
            tasksDone: row.tasks_done,
          },
        ]),
      );
    },
  });
}

export function useWorker(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  return useQuery({
    queryKey: workerKeys.detail(user.id, workerId),
    queryFn: async (): Promise<Worker | null> => {
      const { data, error } = await createClient()
        .from("workers")
        .select(WORKER_COLUMNS)
        .eq("id", workerId)
        .eq("owner_id", owner)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** The latest invite of a worker. */
export function useWorkerInvite(workerId: string, enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: workerKeys.invite(user.id, workerId),
    enabled,
    queryFn: async (): Promise<WorkerInvite | null> => {
      const { data, error } = await createClient()
        .from("worker_invites")
        .select(INVITE_COLUMNS)
        .eq("worker_id", workerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** A worker's fine rights (worker_permission_grants), missing rows read as the defaults. */
export function useWorkerGrants(workerId: string, enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: workerKeys.permissions(user.id, workerId),
    enabled,
    queryFn: async (): Promise<PermissionGrants> => {
      const { data, error } = await createClient()
        .from("worker_permission_grants")
        .select("section, action, allowed")
        .eq("worker_id", workerId)
        .limit(GRANT_ROWS_LIMIT);
      if (error) throw error;
      return grantsFromRows(data);
    },
  });
}

/** Which records a worker sees (worker_data_scopes); no row = everything. */
export function useWorkerScope(workerId: string, enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: workerKeys.scope(user.id, workerId),
    enabled,
    queryFn: async (): Promise<DataScope> => {
      const { data, error } = await createClient()
        .from("worker_data_scopes")
        // One small row; every column, so the app keeps working before and after a new one (36.1).
        .select("*")
        .eq("worker_id", workerId)
        .maybeSingle();
      // Before the migration of 32.1 there is no scope: everything, as before.
      if (error) return FULL_SCOPE;
      return scopeFromRow(data);
    },
  });
}

/**
 * Saves the rights and the scope together as they are switched (32.1): the
 * screen shows the change at once and goes back if a save fails.
 */
export function useSaveWorkerAccess(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const queryClient = useQueryClient();
  const grantsKey = workerKeys.permissions(user.id, workerId);
  const scopeKey = workerKeys.scope(user.id, workerId);
  return useMutation({
    mutationKey: ["workers", "permissions", workerId],
    mutationFn: async ({
      value,
      template,
      before,
    }: {
      value: AccessValue;
      template?: PermissionTemplate;
      before: AccessValue;
    }) => {
      await saveGrants(owner, workerId, value.grants);
      if (!sameScope(value.scope, before.scope)) {
        await saveWorkerScope(clientOps(), { ownerId: owner, workerId, scope: value.scope });
      }
      if (template) track("worker_permission_template_applied", { template });
    },
    onMutate: async ({ value }) => {
      await queryClient.cancelQueries({ queryKey: grantsKey });
      await queryClient.cancelQueries({ queryKey: scopeKey });
      const previous = {
        grants: queryClient.getQueryData<PermissionGrants>(grantsKey),
        scope: queryClient.getQueryData<DataScope>(scopeKey),
      };
      queryClient.setQueryData<PermissionGrants>(grantsKey, value.grants);
      queryClient.setQueryData<DataScope>(scopeKey, value.scope);
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous.grants) queryClient.setQueryData(grantsKey, context.previous.grants);
      if (context?.previous.scope) queryClient.setQueryData(scopeKey, context.previous.scope);
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ["workers", "permissions", workerId] }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: grantsKey });
      void queryClient.invalidateQueries({ queryKey: scopeKey });
    },
  });
}

/** Every right of the catalog as a row, so nothing is left to a default. */
async function saveGrants(ownerId: string, workerId: string, grants: PermissionGrants) {
  await saveWorkerGrants(clientOps(), { ownerId, workerId, grants });
}

/**
 * Saves the rights as they are switched. The screen shows the change at once
 * and goes back if the save fails; the worker's app hears it live (Realtime)
 * and the database applies it to their very next query.
 */
export function useSaveWorkerGrants(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const queryClient = useQueryClient();
  const key = workerKeys.permissions(user.id, workerId);
  return useMutation({
    mutationKey: ["workers", "permissions", workerId],
    mutationFn: async ({
      grants,
      template,
    }: {
      grants: PermissionGrants;
      /** Set when one click of a template filled them. */
      template?: PermissionTemplate;
    }) => {
      await saveGrants(owner, workerId, grants);
      if (template) track("worker_permission_template_applied", { template });
    },
    onMutate: async ({ grants }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PermissionGrants>(key);
      queryClient.setQueryData<PermissionGrants>(key, grants);
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ["workers", "permissions", workerId] }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** Why an invite to an existing account could not be made (InviteErrorCode of the server). */
export class InviteActionError extends Error {
  constructor(readonly code: InviteErrorCode) {
    super(code);
  }
}

/**
 * The owner looks up somebody who already uses the app by their exact
 * @username or short id (28.1): their card, or why not (InviteActionError).
 */
export function useLookupInviteAccount() {
  return useMutation({
    mutationFn: async (value: string): Promise<FoundAccount> => {
      const result = await lookupInviteAccount(value);
      if (!result.ok) throw new InviteActionError(result.error);
      return result.data;
    },
  });
}

/**
 * Worker, permissions, place in the company (manager, groups) and invite in
 * one go; the database picks the invite code and refuses a manager of
 * another owner. With a short id or an e-mail (`target`) the server then
 * names the account behind it (the invite waits in their app) or mails the
 * link to a new person. A short id nobody has is checked first and nothing
 * is created; when the binding fails after all, the new record goes again.
 */
export function useCreateWorker() {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const settings = useUserSettings();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      worker: { name: string; email: string | null; job_title: string | null };
      grants: PermissionGrants;
      /** Null = right under the owner. */
      managerId?: string | null;
      groupIds?: string[];
      /** A short id or an e-mail; the e-mail is also the worker's. */
      target?: InviteTarget;
      /**
       * What else the owner set before the invite (30.2: widgets, dashboard,
       * reward plan), saved after the rights and before the invite exists,
       * so the person never starts with less set than the owner chose.
       */
      prepare?: (workerId: string) => Promise<void>;
      /** "What they'll be able to do", for worker_invited. */
      analytics?: {
        template: "sales" | "coldCaller" | "assistant" | "accountant" | "all" | "custom";
        widgets_limited: boolean;
        reward_template: "coldCaller" | "salesCommission" | "developer" | "assistant" | "none";
        dashboard: "auto" | "space" | "group" | "system";
      };
    }) => {
      const supabase = createClient();
      const groupIds = input.groupIds ?? [];
      const target = input.target;
      if (target && target.kind !== "email") {
        const check = await checkInviteAccount(accountTargetValue(target));
        if (!check.ok) throw new InviteActionError(check.error);
      }
      const { data: worker, error } = await supabase
        .from("workers")
        .insert({ ...input.worker, owner_id: owner, manager_id: input.managerId ?? null })
        .select(WORKER_COLUMNS)
        .single();
      if (error) throw error;
      const undo = () =>
        supabase.from("workers").delete().eq("id", worker.id).eq("owner_id", owner);
      // A record left without its invite would hold a seat of the plan nobody can take: it goes again.
      const created = await (async () => {
        await saveGrants(owner, worker.id, input.grants);
        if (groupIds.length > 0) {
          const { error: groupError } = await supabase.from("worker_group_members").insert(
            groupIds.map((groupId) => ({
              group_id: groupId,
              worker_id: worker.id,
              owner_id: owner,
            })),
          );
          if (groupError) throw groupError;
        }
        if (input.prepare) await input.prepare(worker.id);
        const { data, error: inviteError } = await supabase
          .from("worker_invites")
          .insert({ owner_id: owner, worker_id: worker.id, email: worker.email })
          .select(INVITE_COLUMNS)
          .single();
        if (inviteError) throw inviteError;
        return data;
      })().catch(async (failure: unknown) => {
        await undo();
        throw failure;
      });
      let invite: WorkerInvite = created;
      let bound = false;
      let emailed = false;
      if (target) {
        const result = await bindWorkerInvite({
          inviteId: created.id,
          target: target.kind === "email" ? target.email : accountTargetValue(target),
          locale: settings.locale,
        });
        if (!result.ok) {
          // A short id or username must reach its account; an e-mail keeps the link for a new person.
          if (target.kind !== "email" || result.error === "self" || result.error === "alreadyMember") {
            await undo();
            throw new InviteActionError(result.error);
          }
        } else {
          emailed = result.data.emailed;
        }
        if (result.ok && result.data.bound) {
          bound = true;
          const { data: fresh } = await supabase
            .from("worker_invites")
            .select(INVITE_COLUMNS)
            .eq("id", created.id)
            .maybeSingle();
          if (fresh) invite = fresh;
        }
      }
      track("worker_invited", {
        with_manager: Boolean(input.managerId),
        groups: Math.min(groupIds.length, 200),
        target: bound ? "account" : "link",
        ...input.analytics,
      });
      // An earlier open invite to the same e-mail stopped working (the database replaced it).
      const { count: replaced } = await supabase
        .from("worker_invites")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", owner)
        .eq("replaced_by", created.id);
      return { worker, invite, bound, emailed, replaced: (replaced ?? 0) > 0 };
    },
    onSettled: () => {
      invalidateAll(queryClient, user.id);
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.workers(user.id) });
    },
  });
}

export function useUpdateWorker(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { worker: WorkerInput; grants?: PermissionGrants }) => {
      const { error } = await createClient()
        .from("workers")
        .update(input.worker)
        .eq("id", workerId)
        .eq("owner_id", owner);
      if (error) throw error;
      if (input.grants) await saveGrants(owner, workerId, input.grants);
      track("worker_updated", {});
    },
    onSettled: () => invalidateAll(queryClient, user.id),
  });
}

/**
 * A fresh invite; earlier unused ones stop working. With `previous` naming an
 * account's invite, the fresh one waits in that account's app again and the
 * person gets an e-mail (renewAccountInvite).
 */
export function useRenewInvite(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const settings = useUserSettings();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ email, previous }: { email: string | null; previous?: WorkerInvite | null }) => {
      const supabase = createClient();
      // The new one first, so the old link can say it was replaced (27.1).
      const { data, error } = await supabase
        .from("worker_invites")
        .insert({ owner_id: owner, worker_id: workerId, email })
        .select(INVITE_COLUMNS)
        .single();
      if (error) throw error;
      let invite: WorkerInvite = data;
      let rebound = false;
      if (!previous?.invitee_id && email) {
        // A link for an e-mail: it goes out by e-mail again; an account made
        // with that address since then gets it in the app instead.
        const sent = await bindWorkerInvite({ inviteId: data.id, target: email, locale: settings.locale });
        rebound = sent.ok && sent.data.bound;
      }
      if (rebound) {
        const { data: fresh } = await supabase
          .from("worker_invites")
          .select(INVITE_COLUMNS)
          .eq("id", data.id)
          .maybeSingle();
        if (fresh) invite = fresh;
      } else if (previous?.invitee_id) {
        const bound = await renewAccountInvite({
          inviteId: data.id,
          previousInviteId: previous.id,
          locale: settings.locale,
        });
        if (!bound.ok) {
          await supabase.from("worker_invites").delete().eq("id", data.id);
          throw new InviteActionError(bound.error);
        }
        const { data: fresh } = await supabase
          .from("worker_invites")
          .select(INVITE_COLUMNS)
          .eq("id", data.id)
          .maybeSingle();
        if (fresh) invite = fresh;
      }
      const { error: deleteError } = await supabase
        .from("worker_invites")
        .delete()
        .eq("worker_id", workerId)
        .neq("id", data.id)
        .is("accepted_at", null);
      if (deleteError) throw deleteError;
      track("worker_invite_renewed", {});
      return invite;
    },
    onSuccess: (invite) => queryClient.setQueryData(workerKeys.invite(user.id, workerId), invite),
    onSettled: () => {
      invalidateAll(queryClient, user.id);
      void queryClient.invalidateQueries({ queryKey: subscriptionKeys.workers(user.id) });
    },
  });
}

// ---------------------------------------------------------------------------
// Tasks (owner and worker)
// ---------------------------------------------------------------------------

export function useOpenWorkerTasks(workerId: string | null) {
  const { user } = useSession();
  return useQuery({
    queryKey: workerKeys.tasks(user.id, workerId ?? ""),
    enabled: Boolean(workerId),
    queryFn: async (): Promise<WorkerTask[]> => {
      const { data, error } = await createClient()
        .from("worker_tasks")
        .select(WORKER_TASK_COLUMNS)
        .eq("worker_id", workerId!)
        .neq("status", "done")
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at")
        .limit(OPEN_TASKS_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

export function useDoneWorkerTasks(workerId: string | null, page: number) {
  const { user } = useSession();
  return useQuery({
    queryKey: workerKeys.doneTasks(user.id, workerId ?? "", page),
    enabled: Boolean(workerId),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<{ rows: WorkerTask[]; total: number }> => {
      const { data, error, count } = await createClient()
        .from("worker_tasks")
        .select(WORKER_TASK_COLUMNS, { count: "exact" })
        .eq("worker_id", workerId!)
        .eq("status", "done")
        .order("completed_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (error) throw error;
      return { rows: data, total: count ?? data.length };
    },
  });
}

export function useSaveWorkerTask(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: WorkerTaskInput }): Promise<string> => {
      const supabase = createClient();
      if (id) {
        const { error } = await supabase.from("worker_tasks").update(input).eq("id", id);
        if (error) throw error;
        track("worker_task_saved", { created: false });
        return id;
      }
      const { data, error } = await supabase
        .from("worker_tasks")
        .insert({ ...input, owner_id: owner, worker_id: workerId, assigned_by: user.id })
        .select("id")
        .single();
      if (error) throw error;
      track("worker_task_saved", { created: true });
      return data.id;
    },
    onSettled: () => invalidateAll(queryClient, user.id),
  });
}

export function useDeleteWorkerTask() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await createClient().from("worker_tasks").delete().eq("id", id);
      if (error) throw error;
      track("worker_task_deleted", {});
    },
    onSettled: () => invalidateAll(queryClient, user.id),
  });
}

/** Ticking a task off (or back on). Doing it may create a pending earning in the database. */
export function useSetWorkerTaskStatus() {
  const { user, worker } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TaskStatus }) => {
      const { error } = await createClient().from("worker_tasks").update({ status }).eq("id", id);
      if (error) throw error;
      track("worker_task_status_changed", {
        status: status === "done" ? "done" : "open",
        by: worker ? "worker" : "owner",
      });
    },
    onSettled: () => invalidateAll(queryClient, user.id),
  });
}

// ---------------------------------------------------------------------------
// Work time
// ---------------------------------------------------------------------------

export function useWorkerSessions(workerId: string | null) {
  const { user } = useSession();
  return useQuery({
    queryKey: workerKeys.sessions(user.id, workerId ?? ""),
    enabled: Boolean(workerId),
    queryFn: async (): Promise<WorkSession[]> => {
      const { data, error } = await createClient().rpc("worker_sessions", {
        _worker_id: workerId!,
        _limit: SESSIONS_LIMIT,
        // No cursor: the newest sessions. The generated type misses that the argument is nullable.
        _before: null as unknown as string,
      });
      if (error) throw error;
      return data;
    },
  });
}

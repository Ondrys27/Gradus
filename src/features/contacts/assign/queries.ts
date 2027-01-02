"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOwnedSpaceId, useSession } from "@/features/account/queries";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { clientOps } from "@/lib/ops-client";
import { createClient } from "@/lib/supabase/client";
import { contactFilterValue, contactKeys, type ListFilter } from "../queries";
import {
  ASSIGN_LIMIT,
  assignContacts,
  assignNextContacts,
  setContactsOwner,
  unassignContacts,
  type AssignWhere,
} from "./ops";

/**
 * The owner and the people of contacts on screen (36.1). Every read is the
 * user's own client (RLS); before the migration of 36.1 the columns are
 * missing and the rows simply do not show.
 */

const PAGE = 1000;

export const assignKeys = {
  people: (userId: string, contactId: string) => ["contacts", userId, "people", contactId] as const,
  count: (userId: string, filter: ListFilter) =>
    ["contacts", userId, "filter-count", filter.tableId, filter.term, filter.view ?? null] as const,
  worker: (userId: string, account: string) => ["contacts", userId, "worker-contacts", account] as const,
};

export type ContactPeople = { ownerId: string; assigneeIds: string[] };

/** The owner and the people a contact is given to; null when unknown. */
export function useContactPeople(contactId: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: assignKeys.people(user.id, contactId),
    queryFn: async (): Promise<ContactPeople | null> => {
      const supabase = createClient();
      const [contact, people] = await Promise.all([
        supabase
          .from("contacts")
          .select("owner_id, created_by, user_id")
          .eq("user_id", workspaceId)
          .eq("id", contactId)
          .maybeSingle(),
        supabase
          .from("contact_assignees")
          .select("assignee_id, assigned_at")
          .eq("contact_id", contactId)
          .order("assigned_at")
          .limit(50),
      ]);
      if (contact.error || people.error || !contact.data) return null;
      return {
        ownerId: contact.data.owner_id ?? contact.data.created_by ?? contact.data.user_id,
        assigneeIds: people.data.map((row) => row.assignee_id),
      };
    },
  });
}

/** The table, search and view (36.2) that "select all N" means. */
export type ListScopeFilter = ListFilter & { userId: string; timeZone: string };

function filtered(workspaceId: string, filter: ListScopeFilter) {
  let query = createClient().from("contact_list").select("id", { count: "exact" }).eq("user_id", workspaceId);
  const combined = contactFilterValue(
    { ...filter, view: filter.view && { ...filter.view, sort: null } },
    filter,
  );
  if (combined) query = query.or(combined);
  if (filter.tableId) query = query.eq("table_id", filter.tableId);
  return query;
}

/** How many contacts the table, search and filters find ("select all 88"). */
export function useFilterCount(filter: ListScopeFilter, enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: assignKeys.count(user.id, filter),
    enabled,
    queryFn: async (): Promise<number> => {
      const { count, error } = await filtered(workspaceId, filter).range(0, 0);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** The ids of every contact the filter finds (at most ASSIGN_LIMIT), read when an action runs. */
export async function fetchFilteredIds(workspaceId: string, filter: ListScopeFilter): Promise<string[]> {
  const ids: string[] = [];
  for (let start = 0; start < ASSIGN_LIMIT; start += PAGE) {
    const { data, error } = await filtered(workspaceId, filter)
      .order("created_at")
      .order("id")
      .range(start, Math.min(start + PAGE, ASSIGN_LIMIT) - 1);
    if (error) throw error;
    for (const row of data) if (row.id) ids.push(row.id);
    if (data.length < PAGE) break;
  }
  return ids;
}

export type AssignAction =
  | { kind: "assign"; people: string[] }
  | { kind: "unassign"; people: string[] | null }
  | { kind: "owner"; ownerId: string };

/** Gives, takes away or changes the owner of contacts; the lists read again. */
export function useAssignContacts() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      action,
      contactIds,
      where,
      byFilter,
    }: {
      action: AssignAction;
      contactIds: string[];
      where: Exclude<AssignWhere, "company" | "grady" | "mcp">;
      byFilter?: boolean;
    }): Promise<number> => {
      const env = clientOps();
      if (action.kind === "assign") {
        return assignContacts(env, {
          spaceId: workspaceId,
          contactIds,
          people: action.people,
          where,
          byFilter,
        });
      }
      if (action.kind === "unassign") {
        return unassignContacts(env, { spaceId: workspaceId, contactIds, people: action.people, where });
      }
      return setContactsOwner(env, { spaceId: workspaceId, contactIds, ownerId: action.ownerId, where });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: contactKeys.all(user.id) });
    },
  });
}

/** How many contacts a person owns and has given (for the company card). */
export function useWorkerContacts(account: string | null) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: assignKeys.worker(user.id, account ?? ""),
    enabled: Boolean(account),
    queryFn: async (): Promise<{ owned: number; given: number } | null> => {
      const supabase = createClient();
      const [owned, given] = await Promise.all([
        supabase
          .from("contacts")
          .select("id", { count: "exact", head: true })
          .eq("user_id", workspaceId)
          .eq("owner_id", account!)
          .is("deleted_at", null),
        supabase
          .from("contact_assignees")
          .select("contact_id", { count: "exact", head: true })
          .eq("user_id", workspaceId)
          .eq("assignee_id", account!),
      ]);
      if (owned.error || given.error) return null;
      return { owned: owned.count ?? 0, given: given.count ?? 0 };
    },
  });
}

/** "Give N more unreached" from the company. */
export function useAssignNext() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: { person: string; tableId: string; count: number }) =>
      assignNextContacts(clientOps(), { spaceId: workspaceId, ...args }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: contactKeys.all(user.id) });
    },
  });
}

export type RefillSetting = { tableId: string | null; target: number | null };

/** "Keep N contacts of table X" of a worker (worker_data_scopes, the owner's). */
export function useRefillSetting(workerId: string) {
  const { user } = useSession();
  return useQuery({
    queryKey: ["workers", user.id, "refill", workerId] as const,
    queryFn: async (): Promise<RefillSetting | null> => {
      const { data, error } = await createClient()
        .from("worker_data_scopes")
        .select("*")
        .eq("worker_id", workerId)
        .maybeSingle();
      if (error) return null;
      if (!data) return { tableId: null, target: null };
      // Before the migration of 36.1 the row has no such columns: the setting does not show.
      if (!("refill_table" in data)) return null;
      return { tableId: data.refill_table ?? null, target: data.refill_target ?? null };
    },
  });
}

export function useSaveRefill(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const queryClient = useQueryClient();
  const key = ["workers", user.id, "refill", workerId] as const;
  return useMutation({
    mutationFn: async (value: RefillSetting) => {
      const { error } = await createClient()
        .from("worker_data_scopes")
        .upsert(
          {
            worker_id: workerId,
            owner_id: owner,
            refill_table: value.tableId,
            refill_target: value.tableId ? value.target : null,
          },
          { onConflict: "worker_id" },
        );
      if (error) throw error;
    },
    onMutate: async (value) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<RefillSetting | null>(key);
      queryClient.setQueryData(key, value);
      return { previous };
    },
    onError: (_error, _value, context) => {
      if (context) queryClient.setQueryData(key, context.previous ?? null);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: contactKeys.all(user.id) });
    },
  });
}

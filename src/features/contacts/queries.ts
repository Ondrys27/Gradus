"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { useWorkspace, useWorkspaceId } from "@/features/account/workspace-queries";
import { previewOwnContactsOf } from "@/features/account/workspace";
import { track } from "@/lib/analytics/client";
import { useTimeZone } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { duplicateEmailKey, duplicatePhoneKey } from "./contact-search";
import { contactFilterValue, type ListFilterEnv } from "./list-filter";
import { isEmptyView, orderSpecs, ownContactsFilter, type ListView } from "./list-view";
import {
  addActivity,
  createContact,
  deleteContact,
  moveContactToTable,
  updateContact,
  type MoveToTableArgs,
} from "./ops";
import { clientOps } from "@/lib/ops-client";
import type { ActivityInput, ContactInput } from "./schemas";
import {
  ACTIVITY_COLUMNS,
  CONTACT_COLUMNS,
  CONTACT_DEAL_COLUMNS,
  LIST_COLUMNS,
  TABLE_COLUMNS,
  type Activity,
  type Contact,
  type ContactDeal,
  type ContactListItem,
  type ContactOpenDeal,
  type ContactTable,
} from "./types";
import { newestOpenDealByContact, sortContactDeals } from "@/features/pipeline/contact-deals";

export const PAGE_SIZE = 50;
/** A user has a handful of tables; this only bounds the query. */
const TABLE_LIMIT = 50;
const ACTIVITY_LIMIT = 200;
/** Deals one contact is on, open and closed; a contact has a handful. */
const DEAL_LIMIT = 200;
/** Open deals of one page of contacts. */
const OPEN_DEAL_LIMIT = 500;
const DUPLICATE_LIMIT = 5;
/** Won deals for one page of clients. */
const WON_DEAL_LIMIT = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ListFilter = {
  term: string;
  tableId: string | null;
  /**
   * Only the contacts of this account ("View as" a worker who sees only
   * their own, 36.1): owned or given to them; "" = nobody's.
   */
  ownOf?: string | null;
  /** The sort, conditions and quick filters of the screen (36.2); absent = the usual order. */
  view?: ListView;
};

export { ownContactsFilter };

export { contactFilterValue, type ListFilterEnv };

export const contactKeys = {
  all: (userId: string) => ["contacts", userId] as const,
  lists: (userId: string) => ["contacts", userId, "list"] as const,
  list: (userId: string, filter: ListFilter) => ["contacts", userId, "list", filter] as const,
  tables: (userId: string) => ["contacts", userId, "tables"] as const,
  counts: (userId: string) => ["contacts", userId, "counts"] as const,
  wonDeals: (userId: string, ids: string[]) => ["contacts", userId, "won-deals", ids] as const,
  detail: (userId: string, id: string) => ["contacts", userId, "detail", id] as const,
  entry: (userId: string, id: string) => ["contacts", userId, "entry", id] as const,
  activities: (userId: string, id: string) => ["contacts", userId, "activities", id] as const,
  deals: (userId: string, id: string) => ["contacts", userId, "deals", id] as const,
  /** Under "contacts", so making, moving or deleting a deal reads them again. */
  openDeals: (userId: string, ids: string[]) => ["contacts", userId, "open-deals", ids] as const,
  duplicates: (userId: string, phone: string | null, email: string | null, exclude?: string) =>
    ["contacts", userId, "duplicates", phone, email, exclude ?? null] as const,
};

export function useContactTables() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: contactKeys.tables(user.id),
    queryFn: async (): Promise<ContactTable[]> => {
      const { data, error } = await createClient()
        .from("contact_tables")
        .select(TABLE_COLUMNS)
        .eq("user_id", workspaceId)
        .order("position")
        .limit(TABLE_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/** Contacts per table; the "All" count is their sum. */
export function useTableCounts() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  // "View as" someone who sees only their own contacts: the owner's counts would say more (36.1).
  const ownOf = previewOwnContactsOf(useWorkspace());
  return useQuery({
    queryKey: contactKeys.counts(user.id),
    enabled: ownOf === null,
    queryFn: async (): Promise<Map<string, number>> => {
      const { data, error } = await createClient()
        .from("contact_table_counts")
        .select("table_id, contacts")
        .eq("user_id", workspaceId)
        .limit(TABLE_LIMIT);
      if (error) throw error;
      return new Map(
        data.flatMap((row) => (row.table_id ? [[row.table_id, row.contacts ?? 0] as const] : [])),
      );
    },
  });
}

export type WonDeal = Pick<ContactDeal, "id" | "value" | "currency"> & { contact_id: string };
/** Won deals by contact id; a contact whose page is still loading has no key yet. */
export type WonDealsByContact = Record<string, WonDeal[]>;

async function fetchWonDeals(
  workspaceId: string,
  contactIds: string[],
): Promise<WonDealsByContact> {
  const { data, error } = await createClient()
    .from("deals")
    .select("id, contact_id, value, currency")
    .eq("user_id", workspaceId)
    .in("contact_id", contactIds)
    .not("won_at", "is", null)
    .limit(WON_DEAL_LIMIT);
  if (error) throw error;
  const byContact: WonDealsByContact = Object.fromEntries(contactIds.map((id) => [id, []]));
  for (const deal of data) {
    if (deal.contact_id) byContact[deal.contact_id]?.push({ ...deal, contact_id: deal.contact_id });
  }
  return byContact;
}

function mergeWonDeals(results: UseQueryResult<WonDealsByContact>[]): WonDealsByContact {
  return Object.assign({}, ...results.map((result) => result.data ?? {}));
}

/**
 * Won deals of the contacts on screen, for the count and total in Clients. One query per
 * page of the list, so loading the next page never reads the earlier ones again.
 */
export function useWonDeals(pages: string[][]): WonDealsByContact {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQueries({
    queries: pages.map((ids) => ({
      queryKey: contactKeys.wonDeals(user.id, ids),
      enabled: ids.length > 0,
      queryFn: () => fetchWonDeals(workspaceId, ids),
    })),
    combine: mergeWonDeals,
  });
}

/**
 * Most recently contacted first unless the view sorts; never-contacted at the end; one page
 * at a time. The database sorts and filters (36.2).
 * `keepPrevious`: while another table or search loads, the previous list stays
 * (`isPlaceholderData`), so the page keeps its height and scroll position.
 */
export function useContactList(input: ListFilter, { keepPrevious = false } = {}) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const timeZone = useTimeZone() ?? "UTC";
  const ownOf = previewOwnContactsOf(useWorkspace());
  const { view: inputView, ...rest } = input;
  const view = inputView && !isEmptyView(inputView) ? inputView : undefined;
  const filter: ListFilter = {
    ...rest,
    ...(ownOf === null ? {} : { ownOf }),
    ...(view ? { view } : {}),
  };
  return useInfiniteQuery({
    queryKey: contactKeys.list(user.id, filter),
    placeholderData: keepPrevious ? keepPreviousData : undefined,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<ContactListItem[]> => {
      let query = createClient()
        .from("contact_list")
        // The answers of the table (its own fields as columns) only while a table is open.
        .select(filter.tableId ? `${LIST_COLUMNS}, answers` : LIST_COLUMNS)
        .eq("user_id", workspaceId);
      const combined = contactFilterValue(filter, { userId: user.id, timeZone });
      if (combined) query = query.or(combined);
      if (filter.tableId) query = query.eq("table_id", filter.tableId);
      for (const spec of orderSpecs(view?.sort ?? null)) {
        query = query.order(spec.column, { ascending: spec.ascending, nullsFirst: spec.nullsFirst });
      }
      const { data, error } = await query.range(pageParam, pageParam + PAGE_SIZE - 1);
      if (error) throw error;
      return data as unknown as ContactListItem[];
    },
    getNextPageParam: (last, pages) =>
      last.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
  });
}

/** How many contacts the filter finds in all ("Showing 15 of 88"). */
export function useContactTotal(input: ListFilter) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const timeZone = useTimeZone() ?? "UTC";
  const ownOf = previewOwnContactsOf(useWorkspace());
  // The order does not change how many there are.
  const view = input.view && { ...input.view, sort: null };
  const filter: ListFilter = {
    term: input.term,
    tableId: input.tableId,
    ...(ownOf === null ? {} : { ownOf }),
    ...(view && !isEmptyView(view) ? { view } : {}),
  };
  return useQuery({
    queryKey: [...contactKeys.lists(user.id), "total", filter] as const,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<number> => {
      let query = createClient()
        .from("contact_list")
        .select("id", { count: "exact", head: true })
        .eq("user_id", workspaceId);
      const combined = contactFilterValue(filter, { userId: user.id, timeZone });
      if (combined) query = query.or(combined);
      if (filter.tableId) query = query.eq("table_id", filter.tableId);
      const { count, error } = await query;
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** The cities that are in the table (or in all), with how many contacts each has. */
export function useCityCounts(tableId: string | null, enabled = true) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: [...contactKeys.all(user.id), "cities", tableId] as const,
    enabled,
    queryFn: async (): Promise<{ city: string; contacts: number }[]> => {
      const { data, error } = await createClient().rpc("contact_city_counts", {
        _space: workspaceId,
        ...(tableId ? { _table: tableId } : {}),
      });
      if (error) throw error;
      return (data ?? []).flatMap((row) =>
        row.city ? [{ city: row.city, contacts: Number(row.contacts) }] : [],
      );
    },
  });
}

export function useContact(id: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: contactKeys.detail(user.id, id),
    queryFn: async (): Promise<Contact | null> => {
      // A mistyped address is "not found", not a database error.
      if (!UUID.test(id)) return null;
      const { data, error } = await createClient()
        .from("contacts")
        .select(CONTACT_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** The table the contact is in right now, with the answers given on the way in. */
export function useContactEntry(id: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: contactKeys.entry(user.id, id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("contact_table_entries")
        .select("table_id, answers, moved_at")
        .eq("user_id", workspaceId)
        .eq("contact_id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useActivities(id: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: contactKeys.activities(user.id, id),
    queryFn: async (): Promise<Activity[]> => {
      // Its own rows and the entries of its deals (33.1), as far as the account sees them.
      const { data, error } = await createClient()
        .rpc("contact_history", { _contact: id })
        .select(ACTIVITY_COLUMNS)
        .eq("user_id", workspaceId)
        .order("occurred_at", { ascending: false })
        .limit(ACTIVITY_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Every deal the contact is on, primary or added, open and closed (its
 * history). Empty for an account that may not see the pipeline.
 */
export function useContactDeals(id: string, enabled = true) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: contactKeys.deals(user.id, id),
    enabled,
    queryFn: async (): Promise<ContactDeal[]> => {
      const { data, error } = await createClient()
        .from("deal_contacts")
        .select(CONTACT_DEAL_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("contact_id", id)
        .order("created_at", { ascending: false })
        .limit(DEAL_LIMIT);
      if (error) throw error;
      return sortContactDeals(
        data.flatMap((row) => (row.deal ? [{ ...row.deal, isPrimary: row.is_primary }] : [])),
      );
    },
  });
}

async function fetchOpenDeals(
  workspaceId: string,
  contactIds: string[],
): Promise<Record<string, ContactOpenDeal>> {
  const { data, error } = await createClient()
    .from("deal_contacts")
    .select("contact_id, deal:deals!inner(id, title, created_at)")
    .eq("user_id", workspaceId)
    .in("contact_id", contactIds)
    .is("deal.won_at", null)
    .is("deal.lost_at", null)
    .limit(OPEN_DEAL_LIMIT);
  if (error) throw error;
  return newestOpenDealByContact(data);
}

/**
 * The open deal of each contact on screen, for the link in its Cold Calling row.
 * One query per page of the list, like the won deals in Clients.
 */
export function useOpenDeals(pages: string[][], enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQueries({
    queries: pages.map((ids) => ({
      queryKey: contactKeys.openDeals(user.id, ids),
      enabled: enabled && ids.length > 0,
      queryFn: () => fetchOpenDeals(workspaceId, ids),
    })),
    combine: (results: UseQueryResult<Record<string, ContactOpenDeal>>[]) => ({
      deals: Object.assign({}, ...results.map((result) => result.data ?? {})) as Record<
        string,
        ContactOpenDeal
      >,
      pending: enabled && results.some((result) => result.isPending),
    }),
  });
}

export type Duplicate = Pick<
  Contact,
  "id" | "company_name" | "first_name" | "last_name" | "phone" | "email"
>;

/** Contacts with the same E.164 phone or e-mail. A warning, never a block. */
export function useDuplicates(phone: string, email: string, excludeId?: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const phoneKey = duplicatePhoneKey(phone);
  const emailKey = duplicateEmailKey(email);
  return useQuery({
    queryKey: contactKeys.duplicates(user.id, phoneKey, emailKey, excludeId),
    enabled: phoneKey !== null || emailKey !== null,
    queryFn: async (): Promise<Duplicate[]> => {
      const filters = [
        phoneKey && `phone_normalized.eq.${phoneKey}`,
        emailKey && `email.ilike."${emailKey}"`,
      ].filter(Boolean);
      let query = createClient()
        .from("contacts")
        .select("id, company_name, first_name, last_name, phone, email")
        .eq("user_id", workspaceId)
        .or(filters.join(","));
      if (excludeId) query = query.neq("id", excludeId);
      const { data, error } = await query.limit(DUPLICATE_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/** The database fills phone_normalized and puts the contact into Unreached. */
export function useCreateContact(where: "contacts" | "onboarding" = "contacts") {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ContactInput): Promise<Contact> =>
      createContact(clientOps(), { workspaceId, input, where }),
    onSuccess: (row) => {
      queryClient.setQueryData(contactKeys.detail(user.id, row.id), row);
      return queryClient.invalidateQueries({ queryKey: contactKeys.all(user.id) });
    },
  });
}

export function useUpdateContact(id: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<ContactInput> & { notes?: string | null }) =>
      updateContact(clientOps(), { workspaceId, id, patch }),
    onSuccess: (row) => {
      queryClient.setQueryData(contactKeys.detail(user.id, id), row);
      return queryClient.invalidateQueries({ queryKey: contactKeys.lists(user.id) });
    },
  });
}

export function useDeleteContact(id: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteContact(clientOps(), { workspaceId, id }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: contactKeys.detail(user.id, id) });
      void queryClient.invalidateQueries({ queryKey: contactKeys.all(user.id) });
      // Deals keep their row but lose the contact.
      void queryClient.invalidateQueries({ queryKey: ["pipeline", user.id, "deals"] });
    },
  });
}

/** Every activity moves the contact's last contact; the list reads it again. */
export function useAddActivity(contactId: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ActivityInput): Promise<Activity> =>
      addActivity(clientOps(), { workspaceId, contactId, input }),
    onSuccess: (row) => {
      queryClient.setQueryData<Activity[]>(contactKeys.activities(user.id, contactId), (list) =>
        list ? [row, ...list].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)) : list,
      );
      return queryClient.invalidateQueries({ queryKey: contactKeys.lists(user.id) });
    },
  });
}

export function useDeleteActivity(contactId: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (activityId: string) => {
      const { error } = await createClient()
        .from("contact_activities")
        .delete()
        .eq("user_id", workspaceId)
        .eq("id", activityId);
      if (error) throw error;
      return activityId;
    },
    onSuccess: (activityId) => {
      track("contact_activity_deleted", {});
      queryClient.setQueryData<Activity[]>(contactKeys.activities(user.id, contactId), (list) =>
        list?.filter((item) => item.id !== activityId),
      );
      return queryClient.invalidateQueries({ queryKey: contactKeys.lists(user.id) });
    },
  });
}

/** Moves the contact through moveContact(); lists, counts, history and the table read again. */
export function useMoveContact() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MoveToTableArgs) => moveContactToTable(clientOps(), input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: contactKeys.all(user.id) }),
        // A meeting question may have booked a calendar event.
        queryClient.invalidateQueries({ queryKey: ["calendar", user.id] }),
        // A move out of Unreached pushes the timer's idle deadline and feeds the statistics.
        queryClient.invalidateQueries({ queryKey: ["cold-calling", user.id] }),
        // A follow-up set for today is one of Grady's instant triggers.
        queryClient.invalidateQueries({ queryKey: ["grady", user.id, "suggestions"] }),
      ]),
  });
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { invalidateFinance } from "@/features/finance/queries";
import { companyKeys } from "@/features/workers/company/queries";
import { track } from "@/lib/analytics/client";
import { clientOps } from "@/lib/ops-client";
import { createClient } from "@/lib/supabase/client";
import { orderSpecs, type ListSort } from "@/features/contacts/list-view";
import { applyMove, nextDealPosition, reorderStages, sortStages } from "./board-logic";
import { dealAssigneeIds, nextAssignees } from "./assignees";
import { fetchDealTaskSignals, type DealTaskSignals } from "./health-data";
import {
  addDealContact,
  createDeal,
  deleteDeal,
  moveDeal,
  patchDeal,
  setDealAssignees,
  type DealSource,
} from "./ops";
import { type DealInput, type DealPatch, type StageInput } from "./schemas";
import {
  DEAL_ACTIVITY_COLUMNS,
  DEAL_COLUMNS,
  DEAL_CONTACT_COLUMNS,
  DEAL_EVENT_COLUMNS,
  DEAL_INVOICE_COLUMNS,
  DEAL_MEETING_COLUMNS,
  STAGE_COLUMNS,
  type Deal,
  type DealActivity,
  type DealContact,
  type DealContactLink,
  type DealEventRow,
  type DealInvoice,
  type DealMeeting,
  type Stage,
} from "./types";

/**
 * Open deals are all loaded (this only bounds the query); closed ones pile up over the
 * years, so only the latest of them fill the won and lost columns.
 */
const OPEN_DEAL_LIMIT = 1000;
const CLOSED_DEAL_LIMIT = 500;
const STAGE_LIMIT = 50;
const CONTACT_SUGGESTIONS = 8;
const DEAL_ACTIVITY_LIMIT = 200;
/** A deal has a handful of contacts and a few dozen changes; these only bound the reads. */
const DEAL_CONTACT_LIMIT = 50;
const DEAL_EVENT_LIMIT = 200;
const DEAL_MEETING_LIMIT = 100;
const DEAL_INVOICE_LIMIT = 50;

/**
 * A deal won or un-won moves its contact in or out of Clients, and deals show in
 * the contact detail; the contact screens read again when next shown.
 */
function invalidateContacts(queryClient: ReturnType<typeof useQueryClient>, userId: string) {
  return queryClient.invalidateQueries({ queryKey: ["contacts", userId] });
}

export const pipelineKeys = {
  stages: (userId: string) => ["pipeline", userId, "stages"] as const,
  deals: (userId: string) => ["pipeline", userId, "deals"] as const,
  contacts: (userId: string, term: string) => ["pipeline", userId, "contacts", term] as const,
  dealActivities: (userId: string, dealId: string) =>
    ["pipeline", userId, "deal-activities", dealId] as const,
  /** Everything the detail of one deal reads besides the deal itself. */
  deal: (userId: string, dealId: string) => ["pipeline", userId, "deal", dealId] as const,
  dealContacts: (userId: string, dealId: string) =>
    ["pipeline", userId, "deal", dealId, "contacts"] as const,
  dealEvents: (userId: string, dealId: string) =>
    ["pipeline", userId, "deal", dealId, "events"] as const,
  dealMeetings: (userId: string, dealId: string) =>
    ["pipeline", userId, "deal", dealId, "meetings"] as const,
  dealInvoices: (userId: string, dealId: string) =>
    ["pipeline", userId, "deal", dealId, "invoices"] as const,
  /** One deal read by its id, when the board does not hold it (an old won or lost one). */
  dealRow: (userId: string, dealId: string) => ["pipeline", userId, "deal", dealId, "row"] as const,
  /** Deals a contact is on, for the contact filter. */
  contactDeals: (userId: string, contactId: string) =>
    ["pipeline", userId, "contact-deals", contactId] as const,
  /**
   * The open tasks of deals and the last finished one, for the tiles and the
   * task filters. Under "crmTasks", so every task change reads them again.
   */
  dealSignals: (userId: string) => ["crmTasks", userId, "dealSignals"] as const,
};

/** Deals a contact is on in any role; the deal_contacts of one contact are few. */
const CONTACT_DEAL_LIMIT = 500;

export function useStages() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.stages(user.id),
    queryFn: async (): Promise<Stage[]> => {
      const { data, error } = await createClient()
        .from("pipeline_stages")
        .select(STAGE_COLUMNS)
        .eq("user_id", workspaceId)
        .order("position")
        .limit(STAGE_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

export function useDeals() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.deals(user.id),
    queryFn: async (): Promise<Deal[]> => {
      const supabase = createClient();
      // Separate reads, so old won and lost deals never push an open one off the board.
      const [open, closed] = await Promise.all([
        supabase
          .from("deals")
          .select(DEAL_COLUMNS)
          .eq("user_id", workspaceId)
          .is("won_at", null)
          .is("lost_at", null)
          .order("created_at", { ascending: false })
          .limit(OPEN_DEAL_LIMIT),
        supabase
          .from("deals")
          .select(DEAL_COLUMNS)
          .eq("user_id", workspaceId)
          .or("won_at.not.is.null,lost_at.not.is.null")
          .order("created_at", { ascending: false })
          .limit(CLOSED_DEAL_LIMIT),
      ]);
      if (open.error) throw open.error;
      if (closed.error) throw closed.error;
      return [...open.data, ...closed.data].sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      );
    },
  });
}

/** The open tasks of every deal and when each open deal last had one finished. */
export function useDealTaskSignals(enabled = true) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.dealSignals(user.id),
    enabled,
    queryFn: (): Promise<DealTaskSignals> => fetchDealTaskSignals(createClient(), workspaceId),
  });
}

/** The deals a contact is on (primary or added), for the contact filter of the board. */
export function useContactDealIds(contactId: string | null) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.contactDeals(user.id, contactId ?? ""),
    enabled: Boolean(contactId),
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await createClient()
        .from("deal_contacts")
        .select("deal_id")
        .eq("user_id", workspaceId)
        .eq("contact_id", contactId!)
        .limit(CONTACT_DEAL_LIMIT);
      if (error) throw error;
      return new Set(data.map((row) => row.deal_id));
    },
  });
}

/**
 * One deal by its id, for a deal the board does not hold (an old won or lost
 * deal whose task is overdue). Saving it reads it again.
 */
export function useDealRow(id: string | null, enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.dealRow(user.id, id ?? ""),
    enabled: enabled && Boolean(id),
    queryFn: async (): Promise<Deal | null> => {
      const { data, error } = await createClient()
        .from("deals")
        .select(DEAL_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** A deal's own communication history (e.g. e-mails sent from its detail), newest first. */
export function useDealActivities(dealId: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.dealActivities(user.id, dealId),
    queryFn: async (): Promise<DealActivity[]> => {
      const { data, error } = await createClient()
        .from("contact_activities")
        .select(DEAL_ACTIVITY_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("deal_id", dealId)
        .order("occurred_at", { ascending: false })
        .limit(DEAL_ACTIVITY_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/** Where the new-deal form was opened, for analytics. */
export type { DealSource };

/** New deals start last in their stage. The database stamps entered_stage_at and won_at. */
export function useCreateDeal() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: DealInput & { source?: DealSource }) => {
      const deals = queryClient.getQueryData<Deal[]>(pipelineKeys.deals(user.id)) ?? [];
      // Created straight into a won stage is a win too.
      const stage = queryClient
        .getQueryData<Stage[]>(pipelineKeys.stages(user.id))
        ?.find((item) => item.id === input.stage_id);
      return createDeal(clientOps(), {
        workspaceId,
        input,
        position: nextDealPosition(deals, input.stage_id),
        source: input.source ?? "pipeline",
        stage: stage ?? null,
      });
    },
    onSuccess: (row) => {
      queryClient.setQueryData<Deal[]>(pipelineKeys.deals(user.id), (deals) =>
        deals ? [row, ...deals] : deals,
      );
      void invalidateContacts(queryClient, user.id);
      // A deal created straight into a deposit or won stage books income.
      void invalidateFinance(queryClient, user.id);
    },
  });
}

/**
 * Saves one change from the deal detail (a field at a time). The stage only
 * changes through `useMoveDeal`, the contacts through the deal's contacts.
 * The database logs the change for the history and moves the last activity;
 * a delivery date also moves its calendar event.
 */
export function usePatchDeal(id: string) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    // One save of a deal at a time, in order: two quick changes of a date never
    // land the other way round (the board and the calendar end on the last one).
    scope: { id: `deal-patch:${id}` },
    mutationFn: (patch: DealPatch) => patchDeal(clientOps(), id, patch),
    onSuccess: (row, patch) => {
      queryClient.setQueryData<Deal[]>(pipelineKeys.deals(user.id), (deals) =>
        deals?.map((deal) => (deal.id === row.id ? row : deal)),
      );
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.deal(user.id, id) });
      if ("deadline_date" in patch || "title" in patch) {
        void queryClient.invalidateQueries({ queryKey: ["calendar", user.id] });
      }
      if ("title" in patch) void invalidateContacts(queryClient, user.id);
    },
  });
}

/**
 * Everyone on a deal at once, shown at once on the board and in the detail;
 * a refusal puts the list back. Their tasks, Company and the tiles follow.
 */
export function useSetDealAssignees(id: string) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = pipelineKeys.deals(user.id);
  return useMutation({
    scope: { id: `deal-patch:${id}` },
    mutationFn: ({ ids, before }: { ids: string[]; before: string[] }) =>
      setDealAssignees(clientOps(), { dealId: id, before, ids, from: "detail" }),
    onMutate: async ({ ids }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Deal[]>(key);
      const now = new Date().toISOString();
      queryClient.setQueryData<Deal[]>(key, (deals) =>
        deals?.map((deal) =>
          deal.id === id
            ? {
                ...deal,
                assignees: nextAssignees(
                  (deal.assignees ?? []).length > 0
                    ? deal.assignees!
                    : dealAssigneeIds(deal).map((assignee_id) => ({ assignee_id, created_at: deal.created_at })),
                  ids,
                  now,
                ),
              }
            : deal,
        ),
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (row) => {
      queryClient.setQueryData<Deal[]>(key, (deals) =>
        deals?.map((deal) => (deal.id === row.id ? row : deal)),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.deal(user.id, id) });
      void queryClient.invalidateQueries({ queryKey: ["crmTasks", user.id] });
      void queryClient.invalidateQueries({ queryKey: companyKeys.tree(user.id) });
    },
  });
}

/**
 * A deal made right after a contact was booked for a meeting takes that meeting
 * (the database finds it), so the deal's history shows it. Null: nothing to take.
 */
export function useLinkBookedMeeting() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dealId: string): Promise<string | null> => {
      const { data, error } = await createClient().rpc("link_deal_to_booked_meeting", {
        _deal_id: dealId,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (eventId, dealId) => {
      if (!eventId) return;
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.deal(user.id, dealId) });
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.deals(user.id) });
      void queryClient.invalidateQueries({ queryKey: ["calendar", user.id] });
    },
  });
}

export function useDeleteDeal() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await deleteDeal(clientOps(), id);
      return id;
    },
    onSuccess: (id) => {
      queryClient.setQueryData<Deal[]>(pipelineKeys.deals(user.id), (deals) =>
        deals?.filter((deal) => deal.id !== id),
      );
      void invalidateContacts(queryClient, user.id);
      // Tasks only on this deal went with it.
      void queryClient.invalidateQueries({ queryKey: ["crmTasks", user.id] });
    },
  });
}

export type MoveVariables = { deal: Deal; stage: Stage; lostReason?: string };

/**
 * A stage change. The database restamps entered_stage_at, sets won_at / lost_at and, for a
 * won deal, puts the contact into Clients, so the list is read again once it is saved.
 */
export function useMoveDeal() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = pipelineKeys.deals(user.id);
  return useMutation({
    mutationFn: async ({ deal, stage, lostReason }: MoveVariables) => {
      const deals = queryClient.getQueryData<Deal[]>(key) ?? [];
      await moveDeal(clientOps(), {
        deal,
        stage,
        lostReason,
        position: nextDealPosition(deals, stage.id),
        stages: queryClient.getQueryData<Stage[]>(pipelineKeys.stages(user.id)),
      });
    },
    onMutate: async ({ deal, stage, lostReason }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Deal[]>(key);
      if (previous) {
        const moved = applyMove(previous, deal.id, stage, new Date());
        queryClient.setQueryData<Deal[]>(
          key,
          moved.map((item) =>
            item.id === deal.id && stage.is_lost
              ? { ...item, lost_reason: lostReason || null }
              : item,
          ),
        );
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: (_data, _error, { deal }) => {
      // A deal opened beyond the board (an old won or lost one) is read again too.
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.dealRow(user.id, deal.id) });
      if (queryClient.isMutating({ mutationKey: ["pipeline", "move"] }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: key });
      void invalidateContacts(queryClient, user.id);
      // An open deal again counts the days without a task from its last finished one.
      void queryClient.invalidateQueries({ queryKey: pipelineKeys.dealSignals(user.id) });
      // The database books a deposit or the rest of the deal, or flags what it booked.
      void invalidateFinance(queryClient, user.id);
      // A won deal is one of Grady's instant triggers.
      void queryClient.invalidateQueries({ queryKey: ["grady", user.id, "suggestions"] });
    },
    mutationKey: ["pipeline", "move"],
  });
}

export function useCreateStage() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: StageInput) => {
      const stages = queryClient.getQueryData<Stage[]>(pipelineKeys.stages(user.id)) ?? [];
      const position = stages.length ? Math.max(...stages.map((stage) => stage.position)) + 1 : 0;
      const { data, error } = await createClient()
        .from("pipeline_stages")
        .insert({
          user_id: workspaceId,
          name: input.name,
          color: input.color,
          is_won: input.kind === "won",
          is_lost: input.kind === "lost",
          position,
        })
        .select(STAGE_COLUMNS)
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (row) => {
      track("pipeline_stage_edited", { action: "create" });
      queryClient.setQueryData<Stage[]>(pipelineKeys.stages(user.id), (stages) =>
        stages ? sortStages([...stages, row]) : stages,
      );
    },
  });
}

export function useRenameStage() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { error } = await createClient().from("pipeline_stages").update({ name }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_result, { id, name }) => {
      track("pipeline_stage_edited", { action: "rename" });
      queryClient.setQueryData<Stage[]>(pipelineKeys.stages(user.id), (stages) =>
        stages?.map((stage) => (stage.id === id ? { ...stage, name } : stage)),
      );
    },
  });
}

/**
 * Marks the stage whose deals book a deposit (or, with null, none), and what share
 * of the deal value it is. Only one stage carries the mark; the database moves it.
 */
export function useSetDepositStage() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ stageId, percent }: { stageId: string | null; percent: number }) => {
      const { error } = await createClient().rpc("set_deposit_stage", {
        // The function takes null to clear the mark; the generated type knows only the uuid.
        _stage_id: stageId as string,
        _percent: percent,
      });
      if (error) throw error;
      track("pipeline_stage_edited", { action: "deposit" });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: pipelineKeys.stages(user.id) }),
  });
}

/** Saves only the positions that changed; the board already shows the new order. */
export function useReorderStages() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = pipelineKeys.stages(user.id);
  return useMutation({
    mutationFn: async ({
      changes,
    }: {
      activeId: string;
      overId: string;
      changes: { id: string; position: number }[];
    }) => {
      const results = await Promise.all(
        changes.map(({ id, position }) =>
          createClient().from("pipeline_stages").update({ position }).eq("id", id),
        ),
      );
      const failed = results.find((result) => result.error);
      if (failed?.error) throw failed.error;
      track("pipeline_stage_edited", { action: "reorder" });
    },
    onMutate: async ({ activeId, overId }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Stage[]>(key);
      if (previous) queryClient.setQueryData(key, reorderStages(previous, activeId, overId).stages);
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Deals of the stage move to `moveTo` inside the database function, then the stage goes. */
export function useRemoveStage() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, moveTo }: { id: string; moveTo: string | null }) => {
      const { error } = await createClient().rpc("remove_stage", {
        _stage_id: id,
        _move_to: moveTo ?? undefined,
      });
      if (error) throw error;
      track("pipeline_stage_edited", { action: "remove" });
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: pipelineKeys.stages(user.id) }),
        queryClient.invalidateQueries({ queryKey: pipelineKeys.deals(user.id) }),
        invalidateContacts(queryClient, user.id),
      ]),
  });
}

// --- The deal detail ----------------------------------------------------------

/** The deal's contacts, the primary one first, then in the order they were added. */
export function useDealContacts(dealId: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.dealContacts(user.id, dealId),
    queryFn: async (): Promise<DealContactLink[]> => {
      const { data, error } = await createClient()
        .from("deal_contacts")
        .select(DEAL_CONTACT_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("deal_id", dealId)
        .order("is_primary", { ascending: false })
        .order("position")
        .limit(DEAL_CONTACT_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/** What the database logged about the deal (stage, value, Close Date), newest first. */
export function useDealEvents(dealId: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.dealEvents(user.id, dealId),
    queryFn: async (): Promise<DealEventRow[]> => {
      const { data, error } = await createClient()
        .from("deal_events")
        .select(DEAL_EVENT_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("deal_id", dealId)
        .order("occurred_at", { ascending: false })
        .limit(DEAL_EVENT_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Meetings and other appointments linked to the deal, without its own
 * deadline event. Empty for an account that may not see the calendar.
 */
export function useDealMeetings(dealId: string, enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.dealMeetings(user.id, dealId),
    enabled,
    queryFn: async (): Promise<DealMeeting[]> => {
      const { data, error } = await createClient()
        .from("calendar_events")
        .select(DEAL_MEETING_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("deal_id", dealId)
        .neq("source", "deal_deadline")
        .order("starts_at", { ascending: false })
        .limit(DEAL_MEETING_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/** The deal's invoices for its history; only with the right to see finance. */
export function useDealInvoices(dealId: string, enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: pipelineKeys.dealInvoices(user.id, dealId),
    enabled,
    queryFn: async (): Promise<DealInvoice[]> => {
      const { data, error } = await createClient()
        .from("invoices")
        .select(DEAL_INVOICE_COLUMNS)
        .eq("user_id", workspaceId)
        .eq("deal_id", dealId)
        .order("created_at", { ascending: false })
        .limit(DEAL_INVOICE_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

/**
 * After a change of the deal's contacts: the list, the history, and the board
 * (the primary contact is the deal's contact, and a won deal's contact is a client).
 */
function invalidateDealContacts(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  dealId: string,
) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: pipelineKeys.deal(userId, dealId) }),
    queryClient.invalidateQueries({ queryKey: pipelineKeys.deals(userId) }),
    invalidateContacts(queryClient, userId),
  ]);
}

/** Adds a contact to the deal; the first one becomes its primary contact (the database decides). */
export function useAddDealContact(dealId: string) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      contactId,
      note,
      created,
    }: {
      contactId: string;
      note: string;
      created: boolean;
    }) => {
      return addDealContact(clientOps(), { workspaceId, dealId, contactId, note, created });
    },
    onSettled: () => invalidateDealContacts(queryClient, user.id, dealId),
  });
}

/** The note of a contact on the deal, or making it the primary contact. */
export function useUpdateDealContact(dealId: string) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: { note: string | null } | { is_primary: true };
    }) => {
      const { error } = await createClient().from("deal_contacts").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_result, { patch }) => {
      track("deal_contact_updated", { what: "note" in patch ? "note" : "primary" });
    },
    onSettled: () => invalidateDealContacts(queryClient, user.id, dealId),
  });
}

/** Takes a contact off the deal (the contact stays); the next one becomes primary if needed. */
export function useRemoveDealContact(dealId: string) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; primary: boolean }) => {
      const { error } = await createClient().from("deal_contacts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_result, { primary }) => track("deal_contact_removed", { primary }),
    onSettled: () => invalidateDealContacts(queryClient, user.id, dealId),
  });
}

/** Characters that mean something inside a PostgREST filter or an ILIKE pattern. */
function cleanTerm(term: string) {
  return term.replace(/[%_,()*\\"]/g, " ").trim();
}

/** What the contact picker may ask of the database besides the words typed (36.2). */
export type ContactSearchOptions = {
  /** Only contacts of this city (exactly as written). */
  city?: string | null;
  /** Without it the usual order by company name; the database sorts. */
  sort?: ListSort | null;
};

export function useContactSearch(term: string, options: ContactSearchOptions = {}) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const clean = cleanTerm(term);
  const city = options.city || null;
  const sort = options.sort ?? null;
  const advanced = city !== null || sort !== null;
  return useQuery({
    queryKey: [...pipelineKeys.contacts(user.id, clean), city, sort] as const,
    enabled: clean.length > 0 || city !== null,
    queryFn: async (): Promise<DealContact[]> => {
      const pattern = `%${clean}%`;
      if (!advanced) {
        const { data, error } = await createClient()
          .from("contacts")
          .select("id, company_name, first_name, last_name")
          .eq("user_id", workspaceId)
          .or(`company_name.ilike.${pattern},first_name.ilike.${pattern},last_name.ilike.${pattern}`)
          .order("company_name")
          .limit(CONTACT_SUGGESTIONS);
        if (error) throw error;
        return data;
      }
      // The list of contacts: it knows the last contact and the city, and sorts them.
      let query = createClient()
        .from("contact_list")
        .select("id, company_name, first_name, last_name")
        .eq("user_id", workspaceId);
      if (clean) query = query.ilike("search_name", pattern);
      if (city) query = query.eq("city", city);
      for (const spec of orderSpecs(sort)) {
        query = query.order(spec.column, { ascending: spec.ascending, nullsFirst: spec.nullsFirst });
      }
      const { data, error } = await query.limit(CONTACT_SUGGESTIONS);
      if (error) throw error;
      return data.flatMap((row) => (row.id ? [{ ...row, id: row.id }] : []));
    },
  });
}

/** Quick creation from the deal form: a company name, nothing else. */
export function useCreateContact() {
  const workspaceId = useWorkspaceId();
  return useMutation({
    mutationFn: async (name: string): Promise<DealContact> => {
      const { data, error } = await createClient()
        .from("contacts")
        .insert({ user_id: workspaceId, company_name: name.trim() })
        .select("id, company_name, first_name, last_name")
        .single();
      if (error) throw error;
      track("contact_created", {
        source: "manual",
        where: "pipeline",
        has_email: false,
        has_phone: false,
        has_website: false,
      });
      return data;
    },
  });
}

"use client";

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { useWorkspace, useWorkspaceId } from "@/features/account/workspace-queries";
import { dayRangeToInstants } from "@/features/calendar/calendar-logic";
import { useContactTables } from "@/features/contacts/queries";
import { contactName } from "@/features/contacts/types";
import { useFields } from "@/features/contacts/table-queries";
import { periodRange as weekRange } from "@/features/cold-calling/stats-logic";
import { useDailySeconds } from "@/features/cold-calling/stats-queries";
import { periodRange } from "@/features/finance/finance-logic";
import { milestoneKeys } from "@/features/milestones/queries";
import { track } from "@/lib/analytics/client";
import { createClient } from "@/lib/supabase/client";
import { todayIsoDate, type IsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import type { Database } from "@/types/database";
import { dueFollowUps, stalledCutoff, WIN_RATE_DAYS, type ClosedDeal } from "./dashboard-logic";
import { cleanAnswers, type SurveyAnswers } from "./survey-questions";

type TaskStatus = Database["public"]["Enums"]["task_status"];

/** Bounds; a day holds a handful of each, these only cap the query. */
const OPEN_TASK_LIMIT = 50;
const DONE_TASK_LIMIT = 100;
const FOLLOW_UP_LIMIT = 200;
const STALLED_LIMIT = 5;
const CLOSED_DEAL_LIMIT = 1000;
const OPEN_DEAL_LIMIT = 2000;
const NEW_CONTACT_LIMIT = 8;
const SURVEY_LIMIT = 50;

export const dashboardKeys = {
  all: (userId: string) => ["dashboard", userId] as const,
  tasks: (userId: string, today: IsoDate, timeZone: string) =>
    ["dashboard", userId, "tasks", today, timeZone] as const,
  followUps: (userId: string, tableId: string | null, fieldId: string | null) =>
    ["dashboard", userId, "follow-ups", tableId, fieldId] as const,
  stalled: (userId: string, day: IsoDate) => ["dashboard", userId, "stalled", day] as const,
  closedDeals: (userId: string, day: IsoDate) => ["dashboard", userId, "closed", day] as const,
  activeCount: (userId: string) => ["dashboard", userId, "active-count"] as const,
  activeByStage: (userId: string) => ["dashboard", userId, "active-by-stage"] as const,
  newContactCount: (userId: string, month: IsoDate, timeZone: string) =>
    ["dashboard", userId, "new-contacts", "count", month, timeZone] as const,
  newContacts: (userId: string, month: IsoDate, timeZone: string) =>
    ["dashboard", userId, "new-contacts", "list", month, timeZone] as const,
  surveys: (userId: string) => ["dashboard", userId, "surveys"] as const,
};

/**
 * Dashboard numbers are read again every time the page opens; what was fetched
 * before still shows meanwhile, so coming back never flashes a loading state.
 */
const FRESH = { staleTime: 0 } as const;

/** Today in the user's zone and the instants that bound it. */
export function useToday() {
  const settings = useFormatSettings();
  const today = todayIsoDate(settings);
  const { timeZone } = settings;
  return useMemo(() => {
    const bounds = dayRangeToInstants(today, today, timeZone);
    return { today, timeZone, from: bounds.from, to: bounds.to };
  }, [today, timeZone]);
}

/** Bounds of the current calendar month as instants in the user's zone; `to` is exclusive. */
export function useMonthBounds() {
  const { today, timeZone } = useToday();
  return useMemo(() => {
    const { from, to } = periodRange("thisMonth", today);
    return {
      month: from,
      ...dayRangeToInstants(from, to, timeZone),
      range: { from, to },
    };
  }, [today, timeZone]);
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

const TASK_COLUMNS = "id, title, due_date, status, completed_at, milestone_id";

export type DashTask = {
  id: string;
  title: string;
  due_date: string | null;
  status: TaskStatus;
  completed_at: string | null;
  milestone_id: string;
  milestoneTitle: string | null;
  /** Open direct subtasks; while there are any the task cannot be ticked. */
  openSubtasks: number;
  /** Its last blocker was ticked off today: "you can start" (34.2). */
  unblocked?: boolean;
};

export type TodayTasks = {
  /** Open tasks due today or earlier, most overdue first. */
  open: DashTask[];
  /** All open ones, which may be more than `open` shows. */
  openTotal: number;
  /** Tasks finished today. */
  done: DashTask[];
};

/**
 * Tasks due today or overdue, and the ones finished today, in the user's zone.
 * The account's own day (34.1): in its own company the tasks given to it or to
 * nobody, in another company only the ones given to it.
 */
export function useTodayTasks() {
  const { user } = useSession();
  const { id: workspaceId, role: workspaceRole } = useWorkspace();
  const { today, timeZone, from, to } = useToday();
  // The owner's day: their own space or a company they added (38.1).
  const own = workspaceRole === "owner";
  const mine = own ? `assignee_id.is.null,assignee_id.eq.${user.id}` : `assignee_id.eq.${user.id}`;
  return useQuery({
    ...FRESH,
    queryKey: dashboardKeys.tasks(user.id, today, timeZone),
    queryFn: async (): Promise<TodayTasks> => {
      const supabase = createClient();
      const [open, done] = await Promise.all([
        supabase
          .from("tasks")
          .select(`${TASK_COLUMNS}, milestones!inner(title, status)`, { count: "exact" })
          .eq("user_id", workspaceId)
          .neq("status", "done")
          .lte("due_date", today)
          .eq("milestones.status", "active")
          .or(mine)
          .order("due_date")
          .order("position")
          .limit(OPEN_TASK_LIMIT),
        supabase
          .from("tasks")
          .select(`${TASK_COLUMNS}, milestones(title)`)
          .eq("user_id", workspaceId)
          .eq("status", "done")
          .gte("completed_at", from)
          .lt("completed_at", to)
          .or(mine)
          .order("completed_at", { ascending: false })
          .limit(DONE_TASK_LIMIT),
      ]);
      if (open.error) throw open.error;
      if (done.error) throw done.error;

      // Tasks whose last blocker was ticked off today join the day (34.2), whatever their due date.
      const unblockedIds = new Set<string>();
      const relays = await supabase.rpc("task_unblocked_for_me", {
        _space: workspaceId,
        _since: from,
      });
      if (!relays.error) {
        const known = new Set(open.data.map((task) => task.id));
        const ids = (relays.data ?? [])
          .filter((row) => row.task_kind === "milestone")
          .map((row) => row.task_id);
        for (const id of ids) unblockedIds.add(id);
        const missing = ids.filter((id) => !known.has(id));
        if (missing.length) {
          const extra = await supabase
            .from("tasks")
            .select(`${TASK_COLUMNS}, milestones!inner(title, status)`)
            .in("id", missing)
            .neq("status", "done")
            .eq("milestones.status", "active")
            .limit(OPEN_TASK_LIMIT);
          if (!extra.error) open.data.unshift(...extra.data);
        }
      }

      const remaining = new Map<string, number>();
      if (open.data.length) {
        const { data, error } = await supabase
          .from("tasks")
          .select("parent_task_id")
          .eq("user_id", workspaceId)
          .in(
            "parent_task_id",
            open.data.map((task) => task.id),
          )
          .neq("status", "done")
          .limit(1000);
        if (error) throw error;
        for (const row of data) {
          if (row.parent_task_id) {
            remaining.set(row.parent_task_id, (remaining.get(row.parent_task_id) ?? 0) + 1);
          }
        }
      }

      const toTask = (row: (typeof open.data)[number] | (typeof done.data)[number]): DashTask => {
        const { milestones, ...task } = row;
        return {
          ...task,
          milestoneTitle: milestones?.title ?? null,
          openSubtasks: remaining.get(row.id) ?? 0,
          ...(unblockedIds.has(row.id) ? { unblocked: true } : {}),
        };
      };
      return {
        open: open.data.map(toTask),
        openTotal: open.count ?? open.data.length,
        done: done.data.map(toTask),
      };
    },
  });
}

/** Ticks or unticks a task from the dashboard. The list changes at once and is read again after. */
export function useToggleDashTask() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const { today, timeZone } = useToday();
  const queryClient = useQueryClient();
  const key = dashboardKeys.tasks(user.id, today, timeZone);
  return useMutation({
    mutationFn: async ({ task, done }: { task: DashTask; done: boolean }) => {
      const { error } = await createClient()
        .from("tasks")
        .update({ status: done ? "done" : "todo" })
        .eq("user_id", workspaceId)
        .eq("id", task.id);
      if (error) throw error;
      if (done) track("task_completed", { where: "dashboard" });
      else track("task_reopened", { where: "dashboard" });
    },
    onMutate: async ({ task, done }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<TodayTasks>(key);
      if (previous) {
        queryClient.setQueryData<TodayTasks>(
          key,
          done
            ? {
                open: previous.open.filter((item) => item.id !== task.id),
                openTotal: Math.max(0, previous.openTotal - 1),
                done: [
                  { ...task, status: "done", completed_at: new Date().toISOString() },
                  ...previous.done,
                ],
              }
            : {
                // Back among the open ones only if it is still due; otherwise the read below decides.
                open: [{ ...task, status: "todo", completed_at: null }, ...previous.open],
                openTotal: previous.openTotal + 1,
                done: previous.done.filter((item) => item.id !== task.id),
              },
        );
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => {
      // Milestone progress and the calendar's task items follow the tick.
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: milestoneKeys.all(user.id) });
      void queryClient.invalidateQueries({ queryKey: ["calendar", user.id] });
    },
  });
}

// ---------------------------------------------------------------------------
// Contacts to call back
// ---------------------------------------------------------------------------

const FOLLOW_UP_TABLE = "follow_up";
const FOLLOW_UP_FIELD = "follow_up_at";

export type FollowUp = {
  entryId: string;
  contactId: string;
  name: string;
  dueAt: Date;
};

/** Contacts in the "Follow up" table whose date has come, overdue ones too. */
export function useFollowUpsDue() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const { to } = useToday();
  const tables = useContactTables();
  const fields = useFields();
  const tableId = tables.data?.find((table) => table.system_key === FOLLOW_UP_TABLE)?.id ?? null;
  const fieldId =
    fields.data?.find((field) => field.table_id === tableId && field.system_key === FOLLOW_UP_FIELD)
      ?.id ?? null;
  const ready = !tables.isPending && !fields.isPending;

  return useQuery({
    ...FRESH,
    queryKey: dashboardKeys.followUps(user.id, tableId, fieldId),
    enabled: ready,
    queryFn: async (): Promise<FollowUp[]> => {
      if (!tableId || !fieldId) return [];
      // The date is filtered in the database, so a long table never hides an overdue call.
      // Answers are UTC ISO strings, which compare in time order as text.
      const dueAt = `answers->>${fieldId}`;
      const { data, error } = await createClient()
        .from("contact_table_entries")
        .select("id, contact_id, answers, contact:contacts(company_name, first_name, last_name)")
        .eq("user_id", workspaceId)
        .eq("table_id", tableId)
        .lt(dueAt, to)
        .order(dueAt)
        .limit(FOLLOW_UP_LIMIT);
      if (error) throw error;
      return dueFollowUps(data, fieldId, new Date(to)).map((entry) => ({
        entryId: entry.id,
        contactId: entry.contact_id,
        name: entry.contact ? contactName(entry.contact) : "",
        dueAt: entry.dueAt,
      }));
    },
  });
}

// ---------------------------------------------------------------------------
// Deals
// ---------------------------------------------------------------------------

export type StalledDeal = {
  id: string;
  title: string;
  stage_id: string;
  entered_stage_at: string;
};

/** Open deals standing in one stage longer than the limit, the longest first. */
export function useStalledDeals() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const { today } = useToday();
  return useQuery({
    ...FRESH,
    queryKey: dashboardKeys.stalled(user.id, today),
    queryFn: async (): Promise<{ deals: StalledDeal[]; total: number }> => {
      const { data, error, count } = await createClient()
        .from("deals")
        .select("id, title, stage_id, entered_stage_at", { count: "exact" })
        .eq("user_id", workspaceId)
        .is("won_at", null)
        .is("lost_at", null)
        .lt("entered_stage_at", stalledCutoff(new Date()))
        .order("entered_stage_at")
        .limit(STALLED_LIMIT);
      if (error) throw error;
      return { deals: data, total: count ?? data.length };
    },
  });
}

/** Deals closed (won or lost) in the last 90 days: only the two dates that decide the rate. */
export function useClosedDeals() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const { today } = useToday();
  return useQuery({
    ...FRESH,
    queryKey: dashboardKeys.closedDeals(user.id, today),
    queryFn: async (): Promise<ClosedDeal[]> => {
      const since = new Date(Date.now() - WIN_RATE_DAYS * 86_400_000).toISOString();
      const { data, error } = await createClient()
        .from("deals")
        .select("won_at, lost_at")
        .eq("user_id", workspaceId)
        .or(`won_at.gte.${since},lost_at.gte.${since}`)
        .limit(CLOSED_DEAL_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

export function useActiveDealCount() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    ...FRESH,
    queryKey: dashboardKeys.activeCount(user.id),
    queryFn: async (): Promise<number> => {
      const { count, error } = await createClient()
        .from("deals")
        .select("id", { count: "exact", head: true })
        .eq("user_id", workspaceId)
        .is("won_at", null)
        .is("lost_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Open deals per stage, for the detail of the tile. */
export function useActiveDealsByStage(enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    ...FRESH,
    enabled,
    queryKey: dashboardKeys.activeByStage(user.id),
    queryFn: async (): Promise<Map<string, number>> => {
      const { data, error } = await createClient()
        .from("deals")
        .select("stage_id")
        .eq("user_id", workspaceId)
        .is("won_at", null)
        .is("lost_at", null)
        .limit(OPEN_DEAL_LIMIT);
      if (error) throw error;
      const counts = new Map<string, number>();
      for (const deal of data) counts.set(deal.stage_id, (counts.get(deal.stage_id) ?? 0) + 1);
      return counts;
    },
  });
}

// ---------------------------------------------------------------------------
// Contacts and income
// ---------------------------------------------------------------------------

export function useNewContactCount() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const { month, from, to } = useMonthBounds();
  const { timeZone } = useToday();
  return useQuery({
    ...FRESH,
    queryKey: dashboardKeys.newContactCount(user.id, month, timeZone),
    queryFn: async (): Promise<number> => {
      const { count, error } = await createClient()
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", workspaceId)
        .gte("created_at", from)
        .lt("created_at", to);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Contacts added in the previous calendar month, for the change the widget shows. */
export function usePreviousMonthContactCount() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const { today, timeZone } = useToday();
  const bounds = useMemo(() => {
    const { from, to } = periodRange("lastMonth", today);
    return { month: from, ...dayRangeToInstants(from, to, timeZone) };
  }, [today, timeZone]);
  return useQuery({
    ...FRESH,
    queryKey: dashboardKeys.newContactCount(user.id, bounds.month, timeZone),
    queryFn: async (): Promise<number> => {
      const { count, error } = await createClient()
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", workspaceId)
        .gte("created_at", bounds.from)
        .lt("created_at", bounds.to);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export type NewContact = {
  id: string;
  company_name: string | null;
  first_name: string | null;
  last_name: string | null;
  created_at: string;
};

export function useNewContacts(enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const { month, from, to } = useMonthBounds();
  const { timeZone } = useToday();
  return useQuery({
    ...FRESH,
    enabled,
    queryKey: dashboardKeys.newContacts(user.id, month, timeZone),
    queryFn: async (): Promise<NewContact[]> => {
      const { data, error } = await createClient()
        .from("contacts")
        .select("id, company_name, first_name, last_name, created_at")
        .eq("user_id", workspaceId)
        .gte("created_at", from)
        .lt("created_at", to)
        .order("created_at", { ascending: false })
        .limit(NEW_CONTACT_LIMIT);
      if (error) throw error;
      return data;
    },
  });
}

// ---------------------------------------------------------------------------
// Meeting surveys
// ---------------------------------------------------------------------------

export type MeetingSurvey = {
  id: string;
  deal_id: string;
  created_at: string;
  answers: SurveyAnswers;
  dealTitle: string | null;
  stageName: string | null;
};

export function useMeetingSurveys(enabled: boolean) {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return useQuery({
    ...FRESH,
    enabled,
    queryKey: dashboardKeys.surveys(user.id),
    queryFn: async (): Promise<MeetingSurvey[]> => {
      const { data, error } = await createClient()
        .from("meeting_surveys")
        .select("id, deal_id, created_at, answers, deal:deals(title), stage:pipeline_stages(name)")
        .eq("user_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(SURVEY_LIMIT);
      if (error) throw error;
      return data.map((row) => ({
        id: row.id,
        deal_id: row.deal_id,
        created_at: row.created_at,
        answers: cleanAnswers(row.answers),
        dealTitle: row.deal?.title ?? null,
        stageName: row.stage?.name ?? null,
      }));
    },
  });
}

export function useSaveMeetingSurvey() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      dealId: string;
      stageId: string | null;
      bookingId?: string;
      answers: SurveyAnswers;
    }) => {
      const { error } = await createClient()
        .from("meeting_surveys")
        .insert({
          user_id: workspaceId,
          deal_id: input.dealId,
          stage_id: input.stageId,
          answers: input.answers,
          ...(input.bookingId ? { booking_id: input.bookingId } : {}),
        });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: dashboardKeys.surveys(user.id) }),
        // The survey count unlocks the AI analysis.
        queryClient.invalidateQueries({ queryKey: ["grady", user.id, "sales-analysis"] }),
        // A booked meeting answered leaves "Waiting for you".
        queryClient.invalidateQueries({ queryKey: ["scheduler", user.id, "bookings", "surveys"] }),
      ]),
  });
}

// ---------------------------------------------------------------------------
// Finding clients this week
// ---------------------------------------------------------------------------

/** Seconds spent finding clients this week, day-clipped in the user's zone by the database. */
export function useWeekProspecting() {
  const settings = useFormatSettings();
  const { today } = useToday();
  const range = weekRange({ kind: "week", offset: 0 }, today, settings.weekStartsOn);
  const query = useDailySeconds(range);
  return { query, range, today };
}

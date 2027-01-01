import "server-only";
import { ownsSpace } from "@/features/account/space-owner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dayRangeToInstants } from "@/features/calendar/calendar-logic";
import { contactName } from "@/features/contacts/types";
import { stalledCutoff } from "@/features/dashboard/dashboard-logic";
import { periodRange } from "@/features/finance/finance-logic";
import { loadHealthDigest } from "@/features/pipeline/health-data";
import { serverCan } from "@/features/account/server/permissions";
import { todayIsoDate, type FormatSettings } from "@/lib/format";
import type { Database } from "@/types/database";
import type { UserSituation } from "../situation";
import { loadCashPlan } from "./cash-plan";
import { loadTimeWindow } from "./time-window";
import { loadRewardsSituation } from "./rewards";
import { loadSchedulerSituation } from "@/features/scheduler/server/situation";

type Client = SupabaseClient<Database>;

/** Caps that keep the summary to a few hundred tokens. */
const MILESTONE_LIMIT = 6;
const TASK_LIMIT = 5;
const FOLLOW_UP_LIMIT = 5;
const EVENT_LIMIT = 8;
const STAGE_LIMIT = 30;
const OPEN_DEAL_LIMIT = 2000;
const INVOICE_LIMIT = 5;
const CRM_TASK_LIMIT = 5;

const FOLLOW_UP_TABLE = "follow_up";
const FOLLOW_UP_FIELD = "follow_up_at";

function must<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data;
}

function list<T>(result: { data: T[] | null; error: unknown }): T[] {
  return must(result) ?? [];
}

/**
 * Reads the user's situation with their own client, so RLS keeps every query
 * to what they may see, filtered to their workspace (a worker's is the
 * owner's, within the sections they were given). Days and the month are the
 * user's, in their time zone.
 */
export async function loadSituation(
  supabase: Client,
  settings: FormatSettings,
  country: string | null,
  now: Date = new Date(),
  /** Whose sales tasks count as "yours"; without it, every task the account may see. */
  assigneeId: string | null = null,
): Promise<UserSituation> {
  const today = todayIsoDate(settings, now);
  const { timeZone } = settings;
  const day = dayRangeToInstants(today, today, timeZone);
  const month = periodRange("thisMonth", today);
  const { data: workspaceId, error: workspaceError } = await supabase.rpc("current_workspace_id");
  if (workspaceError) throw workspaceError;
  const ws = workspaceId ?? "";
  // A worker sees amounts and finance summaries only with those rights; RLS
  // cannot hide a column, so the summary leaves them out (the owner always may).
  // The owner: of the own space, or of a company the account added (38.1).
  const owner =
    Boolean(ws) &&
    Boolean(assigneeId) &&
    (assigneeId === ws || (await ownsSpace(supabase, assigneeId!, ws).catch(() => false)));
  const rights = owner
    ? Promise.resolve([true, true] as const)
    : ws
      ? Promise.all([
          serverCan(supabase, ws, "pipeline", "see_amounts").catch(() => false),
          serverCan(supabase, ws, "finance", "summaries").catch(() => false),
        ])
      : Promise.resolve([false, false] as const);
  // Read alongside the rest; it never fails (without statistics the default hours apply).
  const timeWindow = loadTimeWindow(supabase, { timeZone, country, now });

  // The pipeline tiles: a worker counts only their own deals and tasks. They never fail the rest.
  const healthScope = assigneeId && !owner ? assigneeId : null;
  const pipelineHealth = loadHealthDigest(supabase, ws, healthScope, settings, now).catch(
    (error) => {
      console.error("grady pipeline health failed", error);
      return null;
    },
  );

  // The month plan never fails the rest either; without a plan it is null.
  const cashPlan = loadCashPlan(supabase, ws, settings, now);
  // The person's own scheduler (bookings, approvals, the link to send); never fails the rest.
  const scheduler = assigneeId && ws ? loadSchedulerSituation(supabase, assigneeId, ws, now) : Promise.resolve(null);
  // Worker rewards: who is owed what, or the worker's own (28.2); never fails the rest.
  const rewards = loadRewardsSituation(supabase, ws, assigneeId, settings, now);

  const [
    milestones,
    overdue,
    stages,
    openDeals,
    followUpTable,
    events,
    prospecting,
    finance,
    invoices,
    crmOverdue,
    crmToday,
  ] = await Promise.all([
      supabase
        .from("milestones")
        .select("id, title, target_date", { count: "exact" })
        .eq("user_id", ws)
        .eq("status", "active")
        .order("position")
        .limit(MILESTONE_LIMIT),
      supabase
        .from("tasks")
        .select("title, due_date, milestones!inner(status)", { count: "exact" })
        .eq("user_id", ws)
        .neq("status", "done")
        .lte("due_date", today)
        .eq("milestones.status", "active")
        .order("due_date")
        .limit(TASK_LIMIT),
      supabase
        .from("pipeline_stages")
        .select("id, name, is_won, is_lost")
        .eq("user_id", ws)
        .order("position")
        .limit(STAGE_LIMIT),
      supabase
        .from("deals")
        .select("stage_id, value, entered_stage_at")
        .eq("user_id", ws)
        .is("won_at", null)
        .is("lost_at", null)
        .limit(OPEN_DEAL_LIMIT),
      supabase
        .from("contact_tables")
        .select("id, contact_table_fields(id, system_key)")
        .eq("user_id", ws)
        .eq("system_key", FOLLOW_UP_TABLE)
        .maybeSingle(),
      supabase
        .from("calendar_events")
        .select("title, starts_at, all_day")
        .eq("user_id", ws)
        .gte("starts_at", day.from)
        .lt("starts_at", day.to)
        .order("starts_at")
        .limit(EVENT_LIMIT),
      supabase.rpc("prospecting_seconds_for_day", { _day: today, _timezone: timeZone }),
      supabase.rpc("finance_totals", { _from: month.from, _to: month.to }).maybeSingle(),
      // RLS leaves them out for a worker without finance.
      supabase
        .from("invoices")
        .select("number, customer_name, total, currency, due_on", { count: "exact" })
        .eq("user_id", ws)
        .eq("kind", "invoice")
        .in("status", ["open", "sent", "overdue"])
        .lt("due_on", today)
        .order("due_on")
        .limit(INVOICE_LIMIT),
      // Overdue to the minute: due before now and still open.
      mine(
        supabase
          .from("crm_tasks")
          .select(
            "title, due_at, deal:deals(title), contact:contacts(company_name, first_name, last_name)",
            { count: "exact" },
          )
          .eq("user_id", ws)
          .eq("status", "open")
          .lt("due_at", now.toISOString()),
        assigneeId,
      )
        .order("due_at")
        .limit(CRM_TASK_LIMIT),
      mine(
        supabase
          .from("crm_tasks")
          .select("id", { count: "exact", head: true })
          .eq("user_id", ws)
          .eq("status", "open")
          .gte("due_at", now.toISOString())
          .lt("due_at", day.to),
        assigneeId,
      ),
    ]);

  const milestoneRows = list(milestones);
  const counts = new Map<string, { done: number; total: number }>();
  if (milestoneRows.length) {
    const rows = list(
      await supabase
        .from("milestone_task_counts")
        .select("milestone_id, done, total")
        .eq("user_id", ws)
        .in(
          "milestone_id",
          milestoneRows.map((m) => m.id),
        ),
    );
    for (const row of rows) {
      if (row.milestone_id)
        counts.set(row.milestone_id, { done: row.done ?? 0, total: row.total ?? 0 });
    }
  }

  // Open deals per stage; won and lost stages hold no open deals by definition.
  const perStage = new Map<string, { open: number; value: number }>();
  const cutoff = Date.parse(stalledCutoff(now));
  let stalledDeals = 0;
  for (const deal of list(openDeals)) {
    const entry = perStage.get(deal.stage_id) ?? { open: 0, value: 0 };
    entry.open += 1;
    entry.value += Number(deal.value ?? 0);
    perStage.set(deal.stage_id, entry);
    if (Date.parse(deal.entered_stage_at) < cutoff) stalledDeals += 1;
  }

  // Follow-ups whose date has come: the date is filtered in the database, as on the dashboard.
  let followUps: UserSituation["followUps"] = [];
  let followUpsTotal = 0;
  const table = must(followUpTable);
  const fieldId = table?.contact_table_fields.find((f) => f.system_key === FOLLOW_UP_FIELD)?.id;
  if (table && fieldId) {
    const dueAt = `answers->>${fieldId}`;
    const { data, error, count } = await supabase
      .from("contact_table_entries")
      .select("answers, contact:contacts(company_name, first_name, last_name)", { count: "exact" })
      .eq("user_id", ws)
      .eq("table_id", table.id)
      .lt(dueAt, day.to)
      .order(dueAt)
      .limit(FOLLOW_UP_LIMIT);
    if (error) throw error;
    followUps = data.flatMap((entry) => {
      const answers = entry.answers as Record<string, unknown> | null;
      const value = answers?.[fieldId];
      const time = typeof value === "string" ? Date.parse(value) : NaN;
      if (Number.isNaN(time) || !entry.contact) return [];
      return [{ name: contactName(entry.contact), dueAt: new Date(time) }];
    });
    followUpsTotal = count ?? followUps.length;
  }

  const totals = must(finance);
  if (crmToday.error) throw crmToday.error;
  const [seeAmounts, seeFinance] = await rights;

  return {
    today,
    now,
    window: await timeWindow,
    todayStart: new Date(day.from),
    milestones: milestoneRows.map((m) => ({
      title: m.title,
      done: counts.get(m.id)?.done ?? 0,
      total: counts.get(m.id)?.total ?? 0,
      targetDate: m.target_date,
    })),
    milestonesTotal: milestones.count ?? milestoneRows.length,
    overdueTasks: list(overdue).map((t) => ({ title: t.title, dueDate: t.due_date ?? today })),
    overdueTotal: overdue.count ?? 0,
    stages: list(stages)
      .filter((stage) => !stage.is_won && !stage.is_lost)
      .map((stage) => ({
        name: stage.name,
        open: perStage.get(stage.id)?.open ?? 0,
        value: seeAmounts ? (perStage.get(stage.id)?.value ?? 0) : 0,
      })),
    stalledDeals,
    followUps,
    followUpsTotal,
    events: list(events).map((e) => ({
      title: e.title,
      startsAt: new Date(e.starts_at),
      allDay: e.all_day,
    })),
    prospectingSeconds: Number(must(prospecting) ?? 0),
    finance: seeFinance
      ? { income: Number(totals?.income ?? 0), expense: Number(totals?.expense ?? 0) }
      : null,
    overdueInvoices: list(invoices).flatMap((invoice) =>
      invoice.number && invoice.due_on
        ? [
            {
              number: invoice.number,
              customer: invoice.customer_name,
              total: Number(invoice.total),
              currency: invoice.currency,
              dueOn: invoice.due_on,
            },
          ]
        : [],
    ),
    overdueInvoicesTotal: invoices.count ?? 0,
    overdueCrmTasks: list(crmOverdue).map((task) => ({
      title: task.title,
      dueAt: new Date(task.due_at),
      target: task.deal?.title ?? (task.contact ? contactName(task.contact) : null),
    })),
    overdueCrmTasksTotal: crmOverdue.count ?? 0,
    crmTasksDueToday: crmToday.count ?? 0,
    pipelineHealth: await pipelineHealth,
    // Like the month's totals: a worker only with finance summaries.
    cashPlan: seeFinance ? await cashPlan : null,
    scheduler: await scheduler,
    rewards: await rewards,
  };
}

/** Only the tasks given to this account, when one is named. */
function mine<Q extends { eq: (column: "assignee_id", value: string) => Q }>(
  query: Q,
  assigneeId: string | null,
): Q {
  return assigneeId ? query.eq("assignee_id", assigneeId) : query;
}

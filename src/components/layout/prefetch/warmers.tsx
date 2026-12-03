"use client";

import { useEffect, useMemo, useState, type ComponentType } from "react";
import { useSession } from "@/features/account/queries";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { scopeOf } from "@/features/account/workspace";
import { viewDays } from "@/features/calendar/calendar-logic";
import { useCalendarEvents, useMirrors } from "@/features/calendar/queries";
import { loadMirrors, loadView } from "@/features/calendar/view-preference";
import { useChatOverview, useChatPeople } from "@/features/chat/queries";
import { useContactList, useContactTables, useTableCounts } from "@/features/contacts/queries";
import { parseFilters } from "@/features/crm-tasks/logic";
import { useCalendarTasks, useDoneTasks, useOpenTasks, useTargetTasks } from "@/features/crm-tasks/queries";
import { useDashboardContext, useDashboardLayouts } from "@/features/dashboard/widgets/layout-queries";
import { usePlanMonth } from "@/features/finance/plan/queries";
import { planWeekOf, shiftMonth } from "@/features/finance/plan/weeks";
import { useAssignedMilestoneTasks } from "@/features/milestones/assigned-queries";
import { useMilestones } from "@/features/milestones/queries";
import { NoteEditor } from "@/features/notes/note-editor-lazy";
import { useNote, useNotes } from "@/features/notes/queries";
import { useNoteFolders } from "@/features/notes/sharing/queries";
import {
  useDealActivities,
  useDealContacts,
  useDealEvents,
  useDealInvoices,
  useDealMeetings,
  useDeals,
  useStages,
} from "@/features/pipeline/queries";
import { usePipelineHealth } from "@/features/pipeline/use-pipeline-health";
import { useEventTypes, useSchedulerProfile } from "@/features/scheduler/queries";
import { useCompanyGroups, useCompanyTree } from "@/features/workers/company/queries";
import { visibleTables } from "@/features/workers/data-scope";
import { useOpenWorkerTasks } from "@/features/workers/queries";
import { todayIsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import type { NavKey } from "../nav-items";

/**
 * The warmers (35.1): each runs the queries its screen runs first, with the
 * same keys and arguments the screen starts with, and draws nothing. So the
 * screen, opened a moment later, finds its data in the cache and shows it
 * without a skeleton. They read through the user's own client and RLS, like
 * the screen; a section the person may not open is never warmed (the menu
 * does not show it). Keep each one in step with its screen's first render.
 */

function DashboardWarmer() {
  useDashboardLayouts();
  useDashboardContext();
  return null;
}

function MilestonesWarmer() {
  useMilestones();
  return null;
}

function NotesWarmer() {
  const notes = useNotes();
  useNoteFolders();
  // The open note on a computer is the first of the list; on a phone nothing opens.
  const first = notes.data?.[0]?.id ?? null;
  useNote(first);
  useEffect(() => {
    void NoteEditor.preload();
  }, []);
  return null;
}

function ContactsWarmer() {
  useContactTables();
  useTableCounts();
  useContactList({ term: "", tableId: null }, { keepPrevious: true });
  return null;
}

/** As the Cold Calling screen picks its list: Unreached, else the first table but Clients. */
function ColdCallingWarmer() {
  const tables = useContactTables();
  useTableCounts();
  const scope = scopeOf(useWorkspace());
  const shown = useMemo(() => visibleTables(tables.data ?? [], scope), [tables.data, scope]);
  const tableId =
    shown.find((table) => table.system_key === "unreached")?.id ??
    shown.find((table) => table.system_key !== "clients")?.id ??
    null;
  return tableId ? <ContactListWarmer tableId={tableId} /> : null;
}

function ContactListWarmer({ tableId }: { tableId: string }) {
  useContactList({ term: "", tableId });
  return null;
}

function PipelineWarmer() {
  useStages();
  useDeals();
  usePipelineHealth();
  return null;
}

/** The Tasks screen without filters: open and done tasks, the owner's tasks for a worker. */
function TasksWarmer() {
  const settings = useFormatSettings();
  const { worker } = useSession();
  const filters = useMemo(() => parseFilters(new URLSearchParams()), []);
  useOpenTasks(filters, settings);
  useDoneTasks(filters, settings, 0);
  useOpenWorkerTasks(worker?.id ?? null);
  useAssignedMilestoneTasks();
  return null;
}

/** The calendar's view as it will open: the remembered view around today, events, mirrors, tasks. */
function CalendarWarmer() {
  const settings = useFormatSettings();
  const [view] = useState(loadView);
  const [mirrors] = useState(loadMirrors);
  const days = useMemo(
    () => viewDays(view, todayIsoDate(settings), settings.weekStartsOn),
    [view, settings],
  );
  const first = days[0]!;
  const last = days[days.length - 1]!;
  useCalendarEvents(first, last, settings.timeZone, true);
  useMirrors(first, last, mirrors, true);
  useCalendarTasks(first, last, settings.timeZone, mirrors.crmTasks);
  return null;
}

function SchedulerWarmer() {
  const profile = useSchedulerProfile();
  useEventTypes(profile.data?.id);
  return null;
}

/** The month tab: this month's plan and both neighbours (the screen reads all three). */
function FinanceWarmer() {
  const settings = useFormatSettings();
  const month = planWeekOf(todayIsoDate(settings)).month;
  usePlanMonth(month);
  usePlanMonth(shiftMonth(month, -1));
  usePlanMonth(shiftMonth(month, 1));
  return null;
}

function CompanyWarmer() {
  useCompanyTree();
  useCompanyGroups();
  return null;
}

function MessagesWarmer() {
  useChatOverview();
  useChatPeople();
  return null;
}

export const SECTION_WARMERS: Partial<Record<NavKey, ComponentType>> = {
  dashboard: DashboardWarmer,
  milestones: MilestonesWarmer,
  notes: NotesWarmer,
  contacts: ContactsWarmer,
  coldCalling: ColdCallingWarmer,
  pipeline: PipelineWarmer,
  tasks: TasksWarmer,
  calendar: CalendarWarmer,
  scheduler: SchedulerWarmer,
  finance: FinanceWarmer,
  workers: CompanyWarmer,
  messages: MessagesWarmer,
};

/** Everything the deal's detail reads besides the deal itself (the board has it). */
export function DealWarmer({ id }: { id: string }) {
  const canCalendar = useCan("calendar", "view");
  const canInvoices = useCan("invoices", "view");
  useDealContacts(id);
  useDealEvents(id);
  useDealActivities(id);
  useDealMeetings(id, canCalendar);
  useDealInvoices(id, canInvoices);
  useTargetTasks("deal", id);
  return null;
}

/** One note and the editor's code. */
export function NoteWarmer({ id }: { id: string }) {
  useNote(id);
  useEffect(() => {
    void NoteEditor.preload();
  }, []);
  return null;
}

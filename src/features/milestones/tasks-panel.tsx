"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FileUpIcon, ListChecksIcon, ListTreeIcon, NetworkIcon, WorkflowIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { GlowCard } from "@/components/ui/glow-card";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useSession } from "@/features/account/queries";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { track } from "@/lib/analytics/client";
import { useAwardXp } from "@/features/game/queries";
import { useNotesInWork, useTaskNoteTemplates } from "@/features/notes/link-queries";
import { useWriteAndOpen } from "@/features/notes/work-notes";
import {
  MoveTaskError,
  useAssignTasks,
  useDeleteTask,
  useMoveTask,
  useSetTaskStatus,
  type MilestoneRole,
} from "./queries";
import { type MoveVia } from "./schemas";
import {
  assigneeFilterValue,
  filterByAssignee,
  parseAssigneeFilter,
  type AssigneeFilter,
} from "./assignee";
import { QuickAddTask } from "./quick-add";
import { TaskTeamBar } from "./task-team-bar";
import { TaskFormDialog, type TaskFormMode } from "./task-form-dialog";
import { MoveTaskDialog } from "./move-task-dialog";
import { TaskList } from "./task-list";
import { TaskMap } from "./task-map";
import { type TaskHandlers } from "./task-row";
import {
  keyboardTarget,
  MAX_TASK_LEVELS,
  openSubtasks,
  planMove,
  type MoveError,
  type MoveTarget,
} from "./task-tree";
import { useTaskView, type TaskView } from "./task-view-preference";
import type { Milestone, Task } from "./types";
import { useViewTracking } from "@/lib/analytics/use-view-tracking";
import { useUrlIntent } from "@/lib/use-url-intent";
import { MapExportMenu } from "./map-export-menu";
import { MapImportDialog } from "./map-import-dialog";
import { useRelaysAmong, useTaskBadges } from "@/features/task-collab/queries";
import { useReviewGate } from "@/features/task-collab/review-gate";
import { TaskThreadDialog } from "@/features/task-collab/task-thread-dialog";
import { useRelayArrows } from "@/features/task-collab/relay-arrows";

type TaskFormState = { open: boolean; mode: TaskFormMode };

/** The tasks of one milestone as a sortable list or a map, with quick add and task dialogs. */
export function TasksPanel({
  milestone,
  tasks,
  role,
}: {
  milestone: Milestone;
  tasks: Task[];
  /** The account's place at the milestone (34.1); while loading, the section right decides. */
  role?: MilestoneRole;
}) {
  const t = useTranslations("milestones.tasks");
  const tio = useTranslations("milestones.mapIo");
  const milestoneId = milestone.id;
  const [view, setView] = useTaskView();
  useViewTracking("tasks", view);
  const setStatus = useSetTaskStatus(milestoneId);
  const remove = useDeleteTask(milestoneId);
  const assign = useAssignTasks(milestoneId);
  const move = useMoveTask(milestoneId);
  const awardXp = useAwardXp();
  const sectionEdit = useCan("milestones", "edit");
  const workspace = useWorkspace();
  const { user } = useSession();
  // The milestone's own role (34.1): a viewer of the company or an assignee does not change it.
  const canEdit =
    !workspace.readOnly &&
    (role ? role.role === "owner" || role.role === "editor" : sectionEdit);
  const tickable = (task: Task) => !workspace.readOnly && task.assignee_id === user.id;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = useMemo(() => parseAssigneeFilter(searchParams), [searchParams]);
  const filtered = useMemo(() => filterByAssignee(tasks, filter, user.id), [tasks, filter, user.id]);
  const filtering = filter.kind !== "all";
  const shown = filtered.tasks;
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  function applyFilter(next: AssigneeFilter) {
    const params = new URLSearchParams(searchParams);
    const value = assigneeFilterValue(next);
    if (value) params.set("who", value);
    else params.delete("who");
    const query = params.toString();
    router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
    track("milestone_tasks_filtered", { who: next.kind });
  }

  function assignTo(ids: string[], assigneeId: string | null, where: "row" | "map" | "bulk") {
    if (ids.length === 0) return;
    setError(null);
    assign.mutate({ ids, assigneeId, where }, { onError: report });
  }
  const notesInWork = useNotesInWork();
  const noteTemplates = useTaskNoteTemplates(milestoneId, notesInWork.allowed);
  const writeNote = useWriteAndOpen();

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<TaskFormState>({
    open: false,
    mode: { kind: "create", parent: null },
  });
  const [deleting, setDeleting] = useState<{ task: Task; open: boolean } | null>(null);
  const [moving, setMoving] = useState<{ task: Task; open: boolean } | null>(null);
  const quickRef = useRef<HTMLInputElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const [importing, setImporting] = useState<{ open: boolean; file: File | null }>({
    open: false,
    file: null,
  });
  /** After an import the map fits itself into view with the milestone selected. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [alignKey, setAlignKey] = useState<number | undefined>(undefined);

  function showImported() {
    setView("map");
    setSelectedId(milestoneId);
    setAlignKey((key) => (key ?? 0) + 1);
  }

  // A milestone made from an import opens on its map.
  useUrlIntent("imported", () => showImported());

  // Comments, files and relays of the tasks (34.2).
  const taskIds = useMemo(() => tasks.map((task) => task.id), [tasks]);
  const badges = useTaskBadges("milestone", taskIds);
  const relays = useRelaysAmong("milestone", taskIds);
  const [arrows, setArrows] = useRelayArrows();
  const gate = useReviewGate();
  const [reading, setReading] = useState<string | null>(null);
  const openTask = (task: Task) => {
    if (canEdit) setForm({ open: true, mode: { kind: "edit", task } });
    else setReading(task.id);
  };
  // A link to one task (a notification, an e-mail) opens it.
  useUrlIntent("task", (id) => {
    if (tasks.length === 0) return false;
    const task = tasks.find((item) => item.id === id);
    if (task) openTask(task);
    else setReading(id);
  });

  /** The last move of this visit, for ⌘/Ctrl + Z. */
  const lastMove = useRef<{ taskId: string; from: MoveTarget } | null>(null);

  function report(cause: unknown) {
    const message =
      cause instanceof Error ? cause.message : String((cause as { message?: string })?.message);
    setError(
      message.includes("task_has_open_subtasks")
        ? t("errors.openSubtasks")
        : message.includes("task_blocked")
          ? t("errors.blocked")
        : message.includes("task_assignee_invalid")
          ? t("errors.assigneeInvalid")
          : t("errors.saveFailed"),
    );
  }

  function moveMessage(error: MoveError | MoveTaskError["code"]) {
    if (error === "tooDeep") return t("errors.tooDeep", { max: MAX_TASK_LEVELS });
    if (error === "cycle") return t("errors.cycle");
    if (error === "readOnly") return t("errors.readOnly");
    return t("errors.saveFailed");
  }

  /**
   * Every move (map, list, keyboard, undo) goes through here: the same rules
   * first (a move that breaks them stays undone with a short message), then the
   * cache at once and moveTaskAction in the background.
   */
  function moveTask(taskId: string, target: MoveTarget, via: MoveVia) {
    if (!canEdit) return;
    const plan = planMove(tasks, taskId, target);
    if (!plan.ok) {
      setError(moveMessage(plan.error));
      return;
    }
    if (!plan.changed) return;
    setError(null);
    lastMove.current = via === "undo" ? null : { taskId, from: plan.from };
    move.mutate(
      { taskId, target, via },
      {
        onError: (cause) => {
          lastMove.current = null;
          setError(moveMessage(cause instanceof MoveTaskError ? cause.code : "unknown"));
        },
      },
    );
  }

  // ⌘/Ctrl + Z takes the last move back, unless the user is typing or in a dialog.
  const undoRef = useRef<() => void>(() => {});
  useEffect(() => {
    undoRef.current = () => {
      const last = lastMove.current;
      if (last) moveTask(last.taskId, last.from, "undo");
    };
  });
  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.metaKey || event.ctrlKey)) return;
      if (event.shiftKey || event.altKey || event.defaultPrevented || !lastMove.current) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']")
      ) {
        return;
      }
      if (document.querySelector("[role='dialog'][data-open], [role='alertdialog'][data-open]")) {
        return;
      }
      event.preventDefault();
      undoRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canEdit]);

  const handlers: TaskHandlers = {
    tasks: shown,
    allTasks: tasks,
    context: filtered.context,
    noDrag: filtering || selecting,
    tickable,
    onAssign: canEdit ? (task, userId) => assignTo([task.id], userId, "row") : undefined,
    selection: selecting
      ? {
          ids: selected,
          toggle: (task) =>
            setSelected((current) => {
              const next = new Set(current);
              if (!next.delete(task.id)) next.add(task.id);
              return next;
            }),
        }
      : undefined,
    collapsed,
    onToggleCollapsed: (id) =>
      setCollapsed((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    onToggleDone: (task) => {
      const status = task.status === "done" ? "todo" : "done";
      if (status === "done" && openSubtasks(tasks, task.id) > 0) return;
      if (status === "done" && badges.badgeOf(task.id).blockersOpen > 0) {
        setError(t("errors.blocked"));
        return;
      }
      setError(null);
      const run = () => setStatus.mutate(
        { id: task.id, status },
        {
          onError: report,
          // A quiet, small reward: no confetti, just a bit of XP.
          onSuccess: () => {
            if (status === "done") {
              awardXp.mutate({ reason: "task_completed", refId: task.id });
            }
          },
        },
      );
      if (status === "done") gate.guard({ kind: "milestone", id: task.id }, run);
      else run();
    },
    onAddSubtask: (task) => setForm({ open: true, mode: { kind: "create", parent: task } }),
    onEdit: (task) => setForm({ open: true, mode: { kind: "edit", task } }),
    onOpen: openTask,
    badgeOf: badges.badgeOf,
    onKeyMove: (task, direction) => {
      const target = keyboardTarget(tasks, task.id, direction);
      if (target) moveTask(task.id, target, "keyboard");
    },
    onMoveMenu: (task) => setMoving({ task, open: true }),
    readOnly: !canEdit,
    noteTemplates: noteTemplates.data,
    onWriteNote:
      notesInWork.allowed && !notesInWork.readOnly
        ? (task) =>
            writeNote.run(
              { kind: "task", id: task.id, milestoneId },
              task.title,
              noteTemplates.data?.[task.id] ?? null,
            )
        : undefined,
    onDelete: (task) => {
      if (tasks.some((other) => other.parent_task_id === task.id)) {
        setDeleting({ task, open: true });
      } else {
        setError(null);
        remove.mutate(task.id, { onError: report });
      }
    },
  };


  return (
    <GlowCard interactive={false} className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="micro-label">{t("heading")}</h2>
        <div className="flex items-center gap-2">
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              data-tutorial="map-import"
              onClick={() => setImporting({ open: true, file: null })}
              className="min-w-11 rounded-xl px-3 text-sm mouse:h-8"
            >
              <FileUpIcon aria-hidden data-icon="inline-start" />
              <span className="max-sm:sr-only">{tio("importButton")}</span>
            </Button>
          )}
          <MapExportMenu
            milestone={milestone}
            tasks={tasks}
            view={view}
            mapContainer={() => viewRef.current}
            showMap={() => setView("map")}
            onFailed={() => setError(tio("export.failed"))}
          />
          {view === "map" && relays.links.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              aria-pressed={arrows}
              onClick={() => setArrows(!arrows)}
              data-testid="relay-arrows-toggle"
              className="min-w-11 rounded-xl px-3 text-sm mouse:h-8"
              title={t("relayArrows")}
            >
              <WorkflowIcon aria-hidden data-icon="inline-start" />
              <span className="max-sm:sr-only">{t("relayArrows")}</span>
            </Button>
          )}
          <ViewSwitch view={view} onChange={setView} />
        </div>
      </div>

      <TaskTeamBar
        tasks={tasks}
        filter={filter}
        onFilter={applyFilter}
        canAssign={canEdit && view === "list"}
        selecting={selecting && view === "list"}
        onSelecting={(on) => {
          setSelecting(on);
          setSelected(new Set());
        }}
        selected={selected.size}
        onAssignSelected={(userId) => {
          assignTo([...selected], userId, "bulk");
          setSelecting(false);
          setSelected(new Set());
        }}
      />

      {error && <FormAlert>{error}</FormAlert>}
      {writeNote.failed && <FormAlert>{t("writeNoteFailed")}</FormAlert>}

      <div ref={viewRef} className="contents">
        {view === "map" ? (
          <TaskMap
            milestone={milestone}
            tasks={shown}
            onOpen={openTask}
            badgeOf={badges.badgeOf}
            links={arrows ? relays.links : undefined}
            onToggleDone={handlers.onToggleDone}
            onAddChild={(parent) => setForm({ open: true, mode: { kind: "create", parent } })}
            onMove={canEdit && !filtering ? moveTask : undefined}
            readOnly={!canEdit}
            tickable={tickable}
            onAssign={canEdit ? (task, userId) => assignTo([task.id], userId, "map") : undefined}
            selectedId={selectedId}
            onSelectedChange={setSelectedId}
            alignKey={alignKey}
            onAligned={() => setAlignKey(undefined)}
            onFileDrop={canEdit ? (file) => setImporting({ open: true, file }) : undefined}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<ListChecksIcon />}
            title={filtering && tasks.length > 0 ? t("emptyFilteredTitle") : t("emptyTitle")}
            description={
              filtering && tasks.length > 0 ? t("emptyFilteredDescription") : t("emptyDescription")
            }
            action={
              canEdit && (
                <Button variant="outline" onClick={() => quickRef.current?.focus()}>
                  {t("emptyAction")}
                </Button>
              )
            }
          />
        ) : (
          <TaskList
            handlers={handlers}
            onMove={(taskId, target) => moveTask(taskId, target, "list")}
          />
        )}
      </div>

      {canEdit && (
        <QuickAddTask
          milestoneId={milestoneId}
          tasks={tasks}
          inputRef={quickRef}
          onError={(cause) => {
            setError(null);
            report(cause);
          }}
        />
      )}

      {canEdit && (
        <MapImportDialog
          open={importing.open}
          onOpenChange={(open) => setImporting((current) => ({ ...current, open }))}
          target={{ kind: "milestone", milestone, tasks }}
          initialFile={importing.file}
          onImported={showImported}
        />
      )}

      <TaskFormDialog
        open={form.open}
        onOpenChange={(open) => setForm((current) => ({ ...current, open }))}
        milestoneId={milestoneId}
        tasks={tasks}
        mode={form.mode}
      />

      <TaskThreadDialog
        task={reading ? { kind: "milestone", id: reading } : null}
        onClose={() => setReading(null)}
      />
      {gate.dialog}

      <MoveTaskDialog
        open={moving?.open ?? false}
        onOpenChange={(open) => setMoving((current) => current && { ...current, open })}
        milestoneTitle={milestone.title}
        tasks={tasks}
        task={moving?.task ?? null}
        onMove={(taskId, target) => moveTask(taskId, target, "menu")}
      />

      {deleting && (
        <ConfirmDialog
          open={deleting.open}
          onOpenChange={(open) => setDeleting((current) => current && { ...current, open })}
          title={t("deleteDialog.title")}
          description={t("deleteDialog.description", {
            title: deleting.task.title,
            count: tasks.filter((task) => task.parent_task_id === deleting.task.id).length,
          })}
          confirmLabel={t("deleteDialog.confirm")}
          cancelLabel={t("deleteDialog.cancel")}
          closeLabel={t("form.close")}
          onConfirm={() => {
            setError(null);
            remove.mutate(deleting.task.id, { onError: report });
            setDeleting({ ...deleting, open: false });
          }}
        />
      )}
    </GlowCard>
  );
}

function ViewSwitch({ view, onChange }: { view: TaskView; onChange: (view: TaskView) => void }) {
  const t = useTranslations("milestones.tasks.view");
  const options = [
    { value: "list", icon: ListTreeIcon },
    { value: "map", icon: NetworkIcon },
  ] as const;

  return (
    <div
      role="group"
      aria-label={t("label")}
      data-tutorial="task-view"
      className="flex rounded-xl border border-line bg-canvas-deep/40 p-0.5"
    >
      {options.map(({ value, icon: Icon }) => (
        <button
          key={value}
          type="button"
          data-tutorial={`task-view-${value}`}
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={cn(
            "flex h-11 cursor-pointer items-center gap-1.5 rounded-[10px] px-3 text-sm font-medium text-ink-muted transition-colors outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-8",
            view === value && "bg-surface-hover text-ink shadow-glow",
          )}
        >
          <Icon aria-hidden className="size-4" />
          {t(value)}
        </button>
      ))}
    </div>
  );
}

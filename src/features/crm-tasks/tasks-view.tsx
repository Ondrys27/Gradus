"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { ChevronDownIcon, ListChecksIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { Pager } from "@/features/finance/pager";
import { PAGE_SIZE as OWNER_PAGE_SIZE } from "@/features/workers/logic";
import {
  useDoneWorkerTasks,
  useOpenWorkerTasks,
  useSetWorkerTaskStatus,
} from "@/features/workers/queries";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useUrlIntent } from "@/lib/use-url-intent";
import { cn } from "@/lib/utils";
import { canCreateTask } from "./access";
import {
  DEFAULT_FILTERS,
  effectiveStatus,
  filtersToSearch,
  groupTasks,
  ownerTaskPasses,
  parseFilters,
  type TaskFilters,
  type TaskGroup,
} from "./logic";
import { DONE_PAGE_SIZE, OPEN_LIMIT, useCrmTask, useDoneTasks, useOpenTasks } from "./queries";
import { TaskDialog } from "./task-dialog";
import { TaskFilterBar } from "./task-filters";
import { MilestoneTaskRow, OwnerTaskRow, TaskRow } from "./task-row";
import {
  useAssignedMilestoneTasks,
  useToggleAssignedTask,
} from "@/features/milestones/assigned-queries";
import { itemTiming } from "./timing";
import { useTaskBadges } from "@/features/task-collab/queries";
import { useReviewGate } from "@/features/task-collab/review-gate";
import { TaskThreadDialog } from "@/features/task-collab/task-thread-dialog";
import type { TaskRef } from "@/features/task-collab/types";
import type { ListItem } from "./types";
import { useMinuteClock, useTaskDialogs } from "./use-task-dialogs";

/**
 * Úkoly: every sales task of the space by due, in groups (overdue, today,
 * tomorrow, this week, later, done folded). A worker also sees the tasks the
 * owner gave them, each marked where it comes from.
 */
export function TasksView() {
  const t = useTranslations("crmTasks");
  const settings = useFormatSettings();
  const workspace = useWorkspace();
  const { user, worker } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseFilters(new URLSearchParams(searchParams)), [searchParams]);
  const now = useMinuteClock();
  const actions = useTaskDialogs(now);
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [donePage, setDonePage] = useState(0);
  const [ownerDonePage, setOwnerDonePage] = useState(0);
  const [requested, setRequested] = useState<string | null>(null);
  const requestedTask = useCrmTask(requested);

  const open = useOpenTasks(filters, settings);
  const done = useDoneTasks(filters, settings, donePage);
  // A worker's own tasks from the owner; nothing is read for an owner.
  const ownerOpen = useOpenWorkerTasks(worker?.id ?? null);
  const ownerDone = useDoneWorkerTasks(worker?.id ?? null, ownerDonePage);
  const setOwnerStatus = useSetWorkerTaskStatus();
  // Tasks of milestones given to the account (34.1), with the milestone's label.
  const assigned = useAssignedMilestoneTasks();
  const toggleAssigned = useToggleAssignedTask();
  // Comments, files and relays (34.2): the thread of a task without its own detail, the
  // badges of every row, and "the comments are handled?" before a task is done.
  const [thread, setThread] = useState<TaskRef | null>(null);
  const gate = useReviewGate();
  useUrlIntent("milestoneTask", (id) => setThread({ kind: "milestone", id }));
  useUrlIntent("ownerTask", (id) => setThread({ kind: "owner", id }));

  // A link to one task (from Grady, the calendar) opens its detail.
  useUrlIntent("task", (id) => {
    setRequested(id);
  });
  // The dashboard's quick action (28.5): a new task right away.
  useUrlIntent("new", (value) => {
    if (value === "task" && canCreateTask(workspace, "any")) setAdding(true);
  });
  const openTask = actions.open;
  useEffect(() => {
    if (!requested || requestedTask.data === undefined) return;
    if (requestedTask.data) openTask(requestedTask.data);
    setRequested(null);
  }, [requested, requestedTask.data, openTask]);

  function apply(next: TaskFilters) {
    setDonePage(0);
    setOwnerDonePage(0);
    router.replace(`${pathname}${filtersToSearch(next, new URLSearchParams(searchParams))}`, {
      scroll: false,
    });
  }

  const status = effectiveStatus(filters);
  const wantsOpen = status !== "done";
  const wantsDone = status !== "open";

  const passes = (task: { due_date: string | null; status: string }) =>
    ownerTaskPasses(
      { dueDay: task.due_date, done: task.status === "done" },
      filters,
      user.id,
      now,
      settings,
    );

  const groups = useMemo(() => {
    const items: ListItem[] = [
      ...(wantsOpen ? (open.data ?? []) : []).map((task): ListItem => ({
        kind: "crm",
        key: `crm:${task.id}`,
        task,
      })),
      ...(wantsOpen && worker ? (ownerOpen.data ?? []) : [])
        .filter(passes)
        .map((task): ListItem => ({ kind: "owner", key: `owner:${task.id}`, task })),
      ...(wantsOpen ? (assigned.data ?? []) : [])
        .filter(passes)
        .map((task): ListItem => ({ kind: "milestone", key: `milestone:${task.id}`, task })),
    ];
    return groupTasks(items, itemTiming, now, settings).filter((group) => group.group !== "done");
    // `passes` reads the same filters, user and clock listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open.data, ownerOpen.data, assigned.data, wantsOpen, worker, filters, now, settings, user.id]);

  const crmIds = useMemo(
    () => [...(open.data ?? []), ...(done.data?.rows ?? [])].map((task) => task.id),
    [open.data, done.data],
  );
  const crmBadges = useTaskBadges("crm", crmIds);
  const milestoneBadges = useTaskBadges(
    "milestone",
    useMemo(() => (assigned.data ?? []).map((task) => task.id), [assigned.data]),
  );
  const ownerBadges = useTaskBadges(
    "owner",
    useMemo(
      () => [...(ownerOpen.data ?? []), ...(ownerDone.data?.rows ?? [])].map((task) => task.id),
      [ownerOpen.data, ownerDone.data],
    ),
  );
  const toggleOwner = (task: { id: string; status: string }, status: "todo" | "done") => {
    const run = () => setOwnerStatus.mutate({ id: task.id, status });
    if (status === "done") gate.guard({ kind: "owner", id: task.id }, run);
    else run();
  };

  const doneCrm = wantsDone ? (done.data?.rows ?? []) : [];
  const doneOwner = wantsDone && worker ? (ownerDone.data?.rows ?? []).filter(passes) : [];
  const doneTotal =
    (wantsDone ? (done.data?.total ?? 0) : 0) +
    (wantsDone && worker ? (ownerDone.data?.total ?? 0) : 0);

  const loading =
    (wantsOpen && open.isPending) ||
    (wantsDone && done.isPending) ||
    (worker && ownerOpen.isPending);
  const failed =
    open.isError || done.isError || ownerOpen.isError || ownerDone.isError || assigned.isError;
  const openCount = groups.reduce((sum, group) => sum + group.items.length, 0);
  const filtered = filtersToSearch(filters) !== "";
  const canAdd = canCreateTask(workspace, "any");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        description={t(worker ? "workerDescription" : "description")}
        actions={
          canAdd && (
            <Button data-tutorial="task-new" onClick={() => setAdding(true)}>
              <PlusIcon aria-hidden data-icon="inline-start" />
              {t("new")}
            </Button>
          )
        }
      />

      <TaskFilterBar filters={filters} onChange={apply} />

      {failed && <FormAlert>{t("loadFailed")}</FormAlert>}
      {(actions.reopenFailed || setOwnerStatus.isError || toggleAssigned.isError) && (
        <FormAlert>{t("section.reopenFailed")}</FormAlert>
      )}

      {loading ? (
        <div className="flex flex-col gap-2" aria-hidden>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-20 w-full" />
          ))}
        </div>
      ) : openCount === 0 && doneTotal === 0 ? (
        filtered ? (
          <EmptyState
            icon={<ListChecksIcon />}
            title={t("emptyFiltered.title")}
            description={t("emptyFiltered.description")}
            action={
              <Button variant="outline" onClick={() => apply(DEFAULT_FILTERS)}>
                {t("filters.clear")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<ListChecksIcon />}
            title={t("empty.title")}
            description={t("empty.description")}
            guide="tasks"
            action={
              canAdd && (
                <Button onClick={() => setAdding(true)}>
                  <PlusIcon aria-hidden data-icon="inline-start" />
                  {t("new")}
                </Button>
              )
            }
          />
        )
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map(({ group, items }) => (
            <GroupSection key={group} group={group} count={items.length}>
              {items.map((item) =>
                item.kind === "crm" ? (
                  <TaskRow
                    key={item.key}
                    task={item.task}
                    now={now}
                    showOrigin={Boolean(worker)}
                    onOpen={actions.open}
                    onComplete={actions.complete}
                    onReopen={actions.reopen}
                    badge={crmBadges.badgeOf(item.task.id)}
                  />
                ) : item.kind === "milestone" ? (
                  <MilestoneTaskRow
                    key={item.key}
                    task={item.task}
                    badge={milestoneBadges.badgeOf(item.task.id)}
                    onOpen={(task) => setThread({ kind: "milestone", id: task.id })}
                    onToggle={(task) => {
                      const run = () =>
                        toggleAssigned.mutate({ task, done: task.status !== "done" });
                      if (task.status === "done") run();
                      else gate.guard({ kind: "milestone", id: task.id }, run);
                    }}
                  />
                ) : (
                  <OwnerTaskRow
                    key={item.key}
                    task={item.task}
                    badge={ownerBadges.badgeOf(item.task.id)}
                    onOpen={(task) => setThread({ kind: "owner", id: task.id })}
                    onToggle={(task) =>
                      toggleOwner(task, task.status === "done" ? "todo" : "done")
                    }
                  />
                ),
              )}
            </GroupSection>
          ))}
          {wantsOpen && (open.data?.length ?? 0) >= OPEN_LIMIT && (
            <p className="text-sm text-ink-muted">
              {t("limited", { count: formatNumber(OPEN_LIMIT, {}, settings) })}
            </p>
          )}

          {doneTotal > 0 && (
            <section aria-labelledby="crm-tasks-done" className="flex flex-col gap-2">
              <h2 id="crm-tasks-done">
                <button
                  type="button"
                  aria-expanded={showDone}
                  aria-controls="crm-tasks-done-list"
                  data-tutorial="crm-task-done-group"
                  onClick={() => setShowDone((value) => !value)}
                  className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-8"
                >
                  <ChevronDownIcon
                    aria-hidden
                    className={cn(
                      "size-4 text-ink-muted transition-transform",
                      !showDone && "-rotate-90",
                    )}
                  />
                  <span className="micro-label">{t("groups.done")}</span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {formatNumber(doneTotal, {}, settings)}
                  </span>
                </button>
              </h2>
              {showDone && (
                <div id="crm-tasks-done-list" className="flex flex-col gap-2">
                  <ul data-stagger="" className="flex flex-col gap-2">
                    {doneCrm.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        now={now}
                        showOrigin={Boolean(worker)}
                        onOpen={actions.open}
                        onComplete={actions.complete}
                        onReopen={actions.reopen}
                        badge={crmBadges.badgeOf(task.id)}
                      />
                    ))}
                  </ul>
                  <Pager
                    page={donePage}
                    pages={Math.max(1, Math.ceil((done.data?.total ?? 0) / DONE_PAGE_SIZE))}
                    onPage={setDonePage}
                  />
                  {doneOwner.length > 0 && (
                    <ul data-stagger="" className="flex flex-col gap-2">
                      {doneOwner.map((task) => (
                        <OwnerTaskRow
                          key={task.id}
                          task={task}
                          badge={ownerBadges.badgeOf(task.id)}
                          onOpen={(item) => setThread({ kind: "owner", id: item.id })}
                          onToggle={(item) => toggleOwner(item, "todo")}
                        />
                      ))}
                    </ul>
                  )}
                  {worker && (
                    <Pager
                      page={ownerDonePage}
                      pages={Math.max(1, Math.ceil((ownerDone.data?.total ?? 0) / OWNER_PAGE_SIZE))}
                      onPage={setOwnerDonePage}
                    />
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <TaskDialog
        open={adding}
        onOpenChange={setAdding}
        target={{ deal: null, contact: null }}
        origin="tasks"
      />
      {actions.dialogs}
      <TaskThreadDialog task={thread} onClose={() => setThread(null)} />
      {gate.dialog}
    </div>
  );
}

const GROUP_TONE: Partial<Record<TaskGroup, string>> = { overdue: "text-pink" };

function GroupSection({
  group,
  count,
  children,
}: {
  group: TaskGroup;
  count: number;
  children: ReactNode;
}) {
  const t = useTranslations("crmTasks.groups");
  const settings = useFormatSettings();
  const id = `crm-tasks-${group}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="flex items-center gap-1.5">
        <span className={cn("micro-label", GROUP_TONE[group])}>{t(group)}</span>
        <span className="text-xs text-ink-muted tabular-nums">
          {formatNumber(count, {}, settings)}
        </span>
      </h2>
      <ul data-stagger="" className="flex flex-col gap-2">
        {/* A ticked row leaves to the side; the rows below glide up (task-row.tsx). */}
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </ul>
    </section>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { TRANSITION } from "@/lib/motion";
import {
  CalendarClockIcon,
  ContactRoundIcon,
  FlagIcon,
  HandshakeIcon,
  MessageSquareTextIcon,
  TimerIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { MemberAvatar } from "@/features/account/member-avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "@/components/ui/status-pill";
import { useCan, useWorkspace } from "@/features/account/workspace-queries";
import { contactName } from "@/features/contacts/types";
import type { WorkerTask } from "@/features/workers/types";
import type { AssignedMilestoneTask } from "@/features/milestones/assigned-queries";
import {
  formatCalendarDate,
  formatDate,
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  todayIsoDate,
} from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { DemoBadge } from "@/features/tutorial/demo-badge";
import { RewardChip } from "@/features/workers/rewards/reward-chip";
import { TaskBadges } from "@/features/task-collab/task-badges";
import { EMPTY_BADGE, type TaskBadge } from "@/features/task-collab/types";
import { ViaBadge } from "@/features/task-collab/via-badge";
import { canTickTask } from "./access";
import { isOverdue } from "./logic";
import { contactHref, dealHref, type CrmTask } from "./types";
import { useAssigneeName } from "./use-assignee-name";
import { crmTiming } from "./timing";

type Props = {
  task: CrmTask;
  now: Date;
  /** Opens the dialog of the note; reopening happens at once. */
  onComplete: (task: CrmTask) => void;
  onReopen: (task: CrmTask) => void;
  onOpen: (task: CrmTask) => void;
  /** A worker's list mixes in the owner's tasks, so every row says where it comes from. */
  showOrigin?: boolean;
  /** Inside a deal or a contact: the link back to it is left out. */
  hideTarget?: "deal" | "contact";
  /** Comments, files and relays of the task (34.2). */
  badge?: TaskBadge;
};

/**
 * A row ticked off leaves to the side and the rows below close the gap
 * (35.2); a row that changes its place glides there. Framer reads the tokens;
 * with reduced motion the list just updates.
 */
const ROW_EXIT = { opacity: 0, x: 16 } as const;
const ROW_TRANSITION = { layout: TRANSITION.enter, opacity: TRANSITION.exit, x: TRANSITION.exit } as const;

/** One sales task: tick, title, what it belongs to, due, length and who does it. */
export function TaskRow({
  task,
  now,
  onComplete,
  onReopen,
  onOpen,
  showOrigin,
  hideTarget,
  badge = EMPTY_BADGE,
}: Props) {
  const t = useTranslations("crmTasks.row");
  const tOrigin = useTranslations("crmTasks.origin");
  const locale = useLocale();
  const settings = useFormatSettings();
  const workspace = useWorkspace();
  const nameOf = useAssigneeName();
  const reduceMotion = useReducedMotion();
  const [pops, setPops] = useState(0);
  const done = task.status === "done";
  const overdue = isOverdue(crmTiming(task), now, settings);
  const due = new Date(task.due_at);
  const canTick = canTickTask(workspace, task);
  const who = nameOf(task.assignee_id);

  return (
    <motion.li
      data-tutorial="crm-task-row"
      layout={reduceMotion ? false : "position"}
      exit={reduceMotion ? undefined : ROW_EXIT}
      transition={ROW_TRANSITION}
      className="flex items-start gap-3 rounded-2xl border border-line bg-surface/70 px-4 py-3"
    >
      <motion.span
        key={pops}
        initial={pops > 0 && !reduceMotion ? { scale: 0.7 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 18 }}
        className="flex pt-0.5"
      >
        <Checkbox
          checked={done}
          disabled={!canTick}
          aria-label={
            done ? t("reopen", { title: task.title }) : t("complete", { title: task.title })
          }
          onCheckedChange={() => {
            if (done) {
              onReopen(task);
            } else {
              setPops((count) => count + 1);
              onComplete(task);
            }
          }}
        />
      </motion.span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <button
          type="button"
          onClick={() => onOpen(task)}
          aria-label={t("open", { title: task.title })}
          className={cn(
            "-my-1 min-h-11 cursor-pointer rounded-lg py-1 text-left text-sm font-medium text-ink outline-none [overflow-wrap:anywhere] hover:text-violet focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-0",
            done && "text-ink-soft line-through decoration-ink-muted/60",
          )}
        >
          {task.title}
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          {showOrigin && <StatusPill tone="violet">{tOrigin("crm")}</StatusPill>}
          <DemoBadge show={task.is_demo} />
          <ViaBadge via={task.created_via} client={task.created_via_client} compact />
          <TaskBadges badge={badge} />
          <RewardChip amount={task.reward_amount} currency={task.reward_currency} />
          {task.deal && hideTarget !== "deal" && (
            <Link
              href={dealHref(task.deal.id)}
              className="inline-flex min-h-11 max-w-full items-center gap-1 text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-0"
            >
              <HandshakeIcon aria-hidden className="size-3.5 shrink-0 text-gold" />
              <span className="truncate">{task.deal.title}</span>
            </Link>
          )}
          {task.contact && hideTarget !== "contact" && (
            <Link
              href={contactHref(task.contact.id)}
              className="inline-flex min-h-11 max-w-full items-center gap-1 text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-0"
            >
              <ContactRoundIcon aria-hidden className="size-3.5 shrink-0 text-teal" />
              <span className="truncate">{contactName(task.contact)}</span>
            </Link>
          )}
          <span className={cn("inline-flex items-center gap-1", overdue && "text-pink")}>
            <CalendarClockIcon aria-hidden className="size-3.5 shrink-0" />
            <time dateTime={task.due_at}>
              {t("due", {
                date: formatDateTime(due, settings),
                relative: formatRelativeTime(due, now, locale),
              })}
            </time>
          </span>
          {overdue && <StatusPill tone="pink">{t("overdue")}</StatusPill>}
          <span className="inline-flex items-center gap-1">
            <TimerIcon aria-hidden className="size-3.5 shrink-0" />
            {t("minutes", { count: formatNumber(task.duration_minutes, {}, settings) })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MemberAvatar userId={task.assignee_id} name={who} className="size-5 text-[9px]" />
            {who}
          </span>
          {done && task.completed_at && (
            <span>
              {t("completedOn", { date: formatDate(new Date(task.completed_at), settings) })}
            </span>
          )}
        </div>
        {done && task.completion_note && (
          <p className="flex gap-1.5 text-xs whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">
            <MessageSquareTextIcon aria-hidden className="mt-px size-3.5 shrink-0" />
            {task.completion_note}
          </p>
        )}
      </div>
    </motion.li>
  );
}

/**
 * A task the owner gave the worker in Workers, in the same list: a day
 * without a time, ticked off at once (no note), marked where it comes from.
 */
export function OwnerTaskRow({
  task,
  onToggle,
  onOpen,
  badge = EMPTY_BADGE,
}: {
  task: WorkerTask;
  onToggle: (task: WorkerTask) => void;
  /** Opens the task with its thread (34.2). */
  onOpen?: (task: WorkerTask) => void;
  badge?: TaskBadge;
}) {
  const t = useTranslations("crmTasks.row");
  const tOrigin = useTranslations("crmTasks.origin");
  const settings = useFormatSettings();
  const workspace = useWorkspace();
  const reduceMotion = useReducedMotion();
  const [pops, setPops] = useState(0);
  const done = task.status === "done";
  const overdue = !done && task.due_date !== null && task.due_date < todayIsoDate(settings);

  return (
    <motion.li
      layout={reduceMotion ? false : "position"}
      exit={reduceMotion ? undefined : ROW_EXIT}
      transition={ROW_TRANSITION}
      className="flex items-start gap-3 rounded-2xl border border-line bg-surface/70 px-4 py-3"
    >
      <motion.span
        key={pops}
        initial={pops > 0 && !reduceMotion ? { scale: 0.7 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 18 }}
        className="flex pt-0.5"
      >
        <Checkbox
          checked={done}
          disabled={workspace.readOnly}
          aria-label={
            done ? t("reopen", { title: task.title }) : t("complete", { title: task.title })
          }
          onCheckedChange={() => {
            if (!done) setPops((count) => count + 1);
            onToggle(task);
          }}
        />
      </motion.span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <TitleButton title={task.title} done={done} onOpen={onOpen ? () => onOpen(task) : undefined} />
        {task.description && (
          <span className="text-xs whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">
            {task.description}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          <StatusPill tone="teal">{tOrigin("owner")}</StatusPill>
          <TaskBadges badge={badge} />
          <RewardChip amount={task.reward_amount} currency={task.reward_currency} />
          {task.due_date && (
            <span className={cn("inline-flex items-center gap-1", overdue && "text-pink")}>
              <CalendarClockIcon aria-hidden className="size-3.5 shrink-0" />
              {t("dueDay", { date: formatCalendarDate(task.due_date, settings) })}
            </span>
          )}
          {overdue && <StatusPill tone="pink">{t("overdue")}</StatusPill>}
          {done && task.completed_at && (
            <span>
              {t("completedOn", { date: formatDate(new Date(task.completed_at), settings) })}
            </span>
          )}
        </div>
      </div>
    </motion.li>
  );
}

/**
 * A task of a milestone given to the account (34.1), in the same list: a day
 * without a time, ticked at once, labelled with its milestone (a link to it).
 */
export function MilestoneTaskRow({
  task,
  onToggle,
  onOpen,
  badge = EMPTY_BADGE,
}: {
  task: AssignedMilestoneTask;
  onToggle: (task: AssignedMilestoneTask) => void;
  /** Opens the task with its thread (34.2). */
  onOpen?: (task: AssignedMilestoneTask) => void;
  badge?: TaskBadge;
}) {
  const t = useTranslations("crmTasks.row");
  const tOrigin = useTranslations("crmTasks.origin");
  const settings = useFormatSettings();
  const workspace = useWorkspace();
  // The milestone opens only with the Milestones right; an assignee alone sees the task here.
  const canOpen = useCan("milestones", "view");
  const reduceMotion = useReducedMotion();
  const done = task.status === "done";
  const overdue = !done && task.due_date !== null && task.due_date < todayIsoDate(settings);
  const label = (
    <StatusPill tone="violet">
      <FlagIcon aria-hidden className="size-3" />
      {tOrigin("milestone", { title: task.milestoneTitle })}
    </StatusPill>
  );

  return (
    <motion.li
      layout={reduceMotion ? false : "position"}
      exit={reduceMotion ? undefined : ROW_EXIT}
      transition={ROW_TRANSITION}
      className="flex items-start gap-3 rounded-2xl border border-line bg-surface/70 px-4 py-3"
      data-testid="milestone-task-row"
    >
      <span className="flex pt-0.5">
        <Checkbox
          checked={done}
          disabled={workspace.readOnly}
          aria-label={done ? t("reopen", { title: task.title }) : t("complete", { title: task.title })}
          onCheckedChange={() => onToggle(task)}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <TitleButton title={task.title} done={done} onOpen={onOpen ? () => onOpen(task) : undefined} />
        {task.description && (
          <span className="line-clamp-3 text-xs whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">
            {task.description}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          {canOpen ? (
            <Link
              href={`/app/milniky/${task.milestone_id}`}
              className="inline-flex min-h-6 items-center gap-1 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-violet/40"
            >
              {label}
            </Link>
          ) : (
            label
          )}
          <RewardChip amount={task.reward_amount} currency={task.reward_currency} />
          {task.due_date && (
            <span className={cn("inline-flex items-center gap-1", overdue && "text-pink")}>
              <CalendarClockIcon aria-hidden className="size-3.5 shrink-0" />
              {t("dueDay", { date: formatCalendarDate(task.due_date, settings) })}
            </span>
          )}
          {overdue && <StatusPill tone="pink">{t("overdue")}</StatusPill>}
          <TaskBadges badge={badge} />
        </div>
      </div>
    </motion.li>
  );
}

/** The title of a row; a button that opens the task when it can be opened. */
function TitleButton({ title, done, onOpen }: { title: string; done: boolean; onOpen?: () => void }) {
  const t = useTranslations("crmTasks.row");
  const className = cn(
    "text-left text-sm font-medium text-ink [overflow-wrap:anywhere]",
    done && "text-ink-soft line-through decoration-ink-muted/60",
  );
  if (!onOpen) return <span className={className}>{title}</span>;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t("open", { title })}
      className={cn(
        className,
        "-my-1 min-h-11 cursor-pointer rounded-lg py-1 outline-none hover:text-violet focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-0",
      )}
    >
      {title}
    </button>
  );
}

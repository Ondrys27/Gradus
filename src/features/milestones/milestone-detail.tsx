"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  CalendarIcon,
  FlagIcon,
  GiftIcon,
  PencilIcon,
  Share2Icon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { GlowCard } from "@/components/ui/glow-card";
import { PageHeader } from "@/components/ui/page-header";
import { ProgressRing } from "@/components/ui/progress-ring";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { formatNumber, todayIsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { MilestoneFormDialog } from "./milestone-form-dialog";
import { Grady } from "@/components/grady/grady";
import { useCan } from "@/features/account/workspace-queries";
import { useAwardXp, useGameCelebrate } from "@/features/game/queries";
import {
  useDeleteMilestone,
  useMilestone,
  useMilestoneReviewPending,
  useMilestoneRole,
  useSetMilestoneStatus,
  useTasks,
} from "./queries";
import { DeadlineLabel } from "./deadline-label";
import { MilestoneShareDialog } from "./milestone-share";
import { CompleteMilestoneButton } from "./complete-milestone-button";
import { countTasks, milestoneCompletion, progressOf } from "./task-tree";
import { TasksPanel } from "./tasks-panel";
import { useNotesInWork } from "@/features/notes/link-queries";
import { WorkNotes } from "@/features/notes/work-notes";
import { CompletionReward } from "@/features/workers/rewards/completion-reward";
import { useManagesRewards } from "@/features/workers/rewards/queries";
import type { Milestone } from "./types";

const RING_SIZE = 220;

export function MilestoneDetail({ id }: { id: string }) {
  const t = useTranslations("milestones");
  const router = useRouter();
  const settings = useFormatSettings();
  const milestoneQuery = useMilestone(id);
  const tasksQuery = useTasks(id);
  const setStatus = useSetMilestoneStatus(id);
  const remove = useDeleteMilestone(id);
  const reviewing = useMilestoneReviewPending(id);
  const celebrate = useGameCelebrate();
  const awardXp = useAwardXp();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const roleQuery = useMilestoneRole(id);
  const role = roleQuery.data;
  // Completing, editing and deleting need the right to edit milestones and to
  // edit this one (34.1: the company may only read it, or it is shared for reading).
  const sectionEdit = useCan("milestones", "edit");
  const canEdit = sectionEdit && (role ? role.role === "owner" || role.role === "editor" : false);

  function complete() {
    setStatus.mutate("completed", {
      onSuccess: (row) => {
        const celebration = (xp?: number) => ({
          title: t("celebration.title"),
          subtitle: row.title,
          reward: row.reward ? t("celebration.reward", { reward: row.reward }) : undefined,
          // XP only the first time; completing it again after reopening awards nothing.
          xp,
        });
        awardXp.mutate(
          {
            reason: "milestone_completed",
            refId: row.id,
            celebration: ({ awarded, xp }) => celebration(awarded ? xp : undefined),
            moment: "milestone",
          },
          // The milestone is done either way; a failed award still celebrates it.
          { onError: () => celebrate(celebration(), "milestone") },
        );
      },
    });
  }

  const backLink = (
    <Link href="/app/milniky" className={buttonVariants({ variant: "ghost", size: "sm" })}>
      <ArrowLeftIcon aria-hidden data-icon="inline-start" />
      {t("backToList")}
    </Link>
  );

  if (milestoneQuery.isPending || tasksQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-72 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  }

  if (milestoneQuery.isError || tasksQuery.isError) {
    return (
      <EmptyState
        icon={<FlagIcon />}
        title={t("loadFailed")}
        action={
          <Button
            variant="outline"
            onClick={() => {
              void milestoneQuery.refetch();
              void tasksQuery.refetch();
            }}
          >
            {t("retry")}
          </Button>
        }
      />
    );
  }

  const milestone = milestoneQuery.data;
  if (!milestone) {
    return (
      <EmptyState
        icon={<FlagIcon />}
        title={t("notFound.title")}
        description={t("notFound.description")}
        action={
          <Link href="/app/milniky" className={buttonVariants()}>
            {t("notFound.action")}
          </Link>
        }
      />
    );
  }

  const tasks = tasksQuery.data;
  const counts = countTasks(tasks);
  const ratio = progressOf(counts);
  const completed = milestone.status === "completed";
  const completion = milestoneCompletion(milestone.status, counts);
  const today = todayIsoDate(settings);

  return (
    <div className="flex flex-col gap-6">
      <div className="-ml-2">{backLink}</div>

      <PageHeader
        title={milestone.title}
        description={milestone.description ?? undefined}
        actions={
          (canEdit || role?.canShare) && (
            <>
              {role?.canShare && (
                <Button variant="outline" data-testid="milestone-share" onClick={() => setSharing(true)}>
                  <Share2Icon aria-hidden data-icon="inline-start" />
                  {t("actions.share")}
                </Button>
              )}
              {canEdit && (
              <>
              <Button variant="outline" data-tutorial="milestone-edit" onClick={() => setEditing(true)}>
                <PencilIcon aria-hidden data-icon="inline-start" />
                {t("actions.edit")}
              </Button>
              <Button variant="outline" data-tutorial="milestone-delete" onClick={() => setDeleting(true)}>
                <Trash2Icon aria-hidden data-icon="inline-start" />
                {t("actions.delete")}
              </Button>
              <CompleteMilestoneButton
                completion={completion}
                pending={setStatus.isPending}
                onComplete={complete}
                onReopen={() => setStatus.mutate("active")}
              />
              </>
              )}
            </>
          )
        }
      />

      {setStatus.isError && <FormAlert>{t("detail.statusFailed")}</FormAlert>}

      <GlowCard
        interactive={false}
        className="flex flex-col items-center gap-6 md:flex-row md:gap-10 md:p-8"
      >
        <ProgressRing
          size={RING_SIZE}
          strokeWidth={14}
          value={counts.done}
          max={counts.total}
          label={t("detail.progress")}
          tone={completed ? "green" : "teal"}
        >
          <AnimatedNumber
            value={ratio}
            format={{ style: "percent" }}
            className="text-4xl font-bold tabular-nums"
          />
        </ProgressRing>

        <div className="flex min-w-0 flex-1 flex-col gap-4 self-stretch">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={milestone.category === "work" ? "violet" : "teal"}>
              {t(`category.${milestone.category}`)}
            </StatusPill>
            {milestone.tag && <StatusPill>{milestone.tag}</StatusPill>}
            {milestone.target_date && (
              <DeadlineLabel
                date={milestone.target_date}
                today={today}
                finished={completed}
                className="text-sm"
                icon={<CalendarIcon aria-hidden className="size-4" />}
              />
            )}
          </div>

          {milestone.reward && (
            <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-gold">
              <GiftIcon
                aria-hidden
                className="size-4 shrink-0 drop-shadow-[0_0_6px_var(--color-gold)]"
              />
              <span className="min-w-0 break-words">
                {t("card.reward", { reward: milestone.reward })}
              </span>
            </p>
          )}

          <p className="text-sm text-ink-soft">
            {counts.total > 0
              ? t("detail.tasksDone", { done: counts.done, total: counts.total })
              : t("card.noTasks")}
          </p>

          {/*
            On a phone three tiles side by side would cut "Rozpracováno", so
            the counts stack as rows (label left, number right) and become
            tiles from sm on (31.2).
          */}
          <dl className="grid gap-2 sm:grid-cols-3 sm:gap-3">
            {(
              [
                ["done", counts.done, "text-green"],
                ["inProgress", counts.inProgress, "text-orange"],
                ["todo", counts.total - counts.done - counts.inProgress, "text-ink"],
              ] as const
            ).map(([key, value, color]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas-deep/40 px-3 py-2 sm:block sm:p-3"
              >
                <dt className="micro-label">{t(`detail.stats.${key}`)}</dt>
                <dd className={cn("text-xl font-bold tabular-nums sm:mt-1 sm:text-2xl", color)}>
                  {formatNumber(value, {}, settings)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </GlowCard>

      {(milestone.ai_feedback || reviewing) && (
        <GlowCard interactive={false} className="flex items-start gap-3 border-teal/40">
          <Grady variant="head" size={40} state={reviewing ? "thinking" : "idle"} />
          <div className="min-w-0 flex-1">
            <p className="micro-label">{t("detail.gradyFeedback")}</p>
            <p
              aria-live="polite"
              className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-ink-soft"
            >
              {milestone.ai_feedback ?? t("detail.gradyReviewing")}
            </p>
          </div>
        </GlowCard>
      )}

      {completed && (
        <GlowCard interactive={false} className="border-green/40">
          <p className="font-semibold text-green">{t("detail.completedTitle")}</p>
          <p className="text-sm text-ink-soft">{t("detail.completedDescription")}</p>
        </GlowCard>
      )}

      <TasksPanel milestone={milestone} tasks={tasks} role={role} />

      <MilestoneReward milestone={milestone} />

      <MilestoneNotes milestone={milestone} />

      <MilestoneFormDialog open={editing} onOpenChange={setEditing} milestone={milestone} />
      <MilestoneShareDialog
        milestone={milestone}
        role={role ?? null}
        open={sharing}
        onClose={() => setSharing(false)}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("delete.title")}
        description={t("delete.description", { title: milestone.title, count: counts.total })}
        confirmLabel={t("delete.confirm")}
        cancelLabel={t("delete.cancel")}
        closeLabel={t("form.close")}
        pending={remove.isPending}
        error={remove.isError ? t("delete.failed") : null}
        onConfirm={() =>
          remove.mutate(undefined, { onSuccess: () => router.replace("/app/milniky") })
        }
      />
    </div>
  );
}

/** The project's reward for a worker (28.2), for whoever manages rewards; nothing without plans. */
function MilestoneReward({ milestone }: { milestone: Milestone }) {
  const manages = useManagesRewards();
  if (!manages && milestone.reward_amount == null) return null;
  return (
    <GlowCard interactive={false} className="p-4 sm:p-5 empty:hidden">
      <CompletionReward
        key={`${milestone.id}-${milestone.reward_amount ?? ""}-${milestone.reward_worker_id ?? ""}`}
        kind="milestone"
        milestoneId={milestone.id}
        amount={milestone.reward_amount ?? null}
        currency={milestone.reward_currency ?? null}
        workerId={milestone.reward_worker_id ?? null}
      />
    </GlowCard>
  );
}

/** The milestone's notes: only in the account's own space, notes are private. */
function MilestoneNotes({ milestone }: { milestone: Milestone }) {
  const { allowed } = useNotesInWork();
  if (!allowed) return null;
  return (
    <GlowCard interactive={false} className="p-4 sm:p-5" data-tutorial="milestone-notes">
      <WorkNotes
        target={{ kind: "milestone", id: milestone.id }}
        title={milestone.title}
        template={null}
      />
    </GlowCard>
  );
}

"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarClockIcon, FlagIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { StatusPill } from "@/components/ui/status-pill";
import { MemberAvatar } from "@/features/account/member-avatar";
import { useActiveMembers } from "@/features/account/active-members";
import { useCan } from "@/features/account/workspace-queries";
import { formatCalendarDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { useFormatSettings } from "@/lib/use-format-settings";
import { TaskCollabPanel } from "./task-collab-panel";
import type { TaskRef } from "./types";
import { ViaBadge } from "./via-badge";

/**
 * A task opened only to read it and talk about it (34.2): a task of a
 * milestone from the Tasks section or a notification, a task the owner gave
 * a worker. Its title, description, due day and who works on it, then the
 * shared layer (relays, files and links, thread).
 */

type Facts = {
  space: string;
  title: string;
  description: string | null;
  dueDay: string | null;
  done: boolean;
  assignee: string | null;
  milestone: { id: string; title: string } | null;
  createdVia: string | null;
  createdViaClient: string | null;
  canEdit: boolean;
};

async function loadFacts(task: TaskRef, userId: string): Promise<Facts | null> {
  const supabase = createClient();
  if (task.kind === "owner") {
    const { data, error } = await supabase
      .from("worker_tasks")
      .select(
        "id, owner_id, worker_id, title, description, due_date, status, created_via, created_via_client, workers(user_id)",
      )
      .eq("id", task.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const worker = data.workers as { user_id: string | null } | null;
    return {
      space: data.owner_id,
      title: data.title,
      description: data.description,
      dueDay: data.due_date,
      done: data.status === "done",
      assignee: worker?.user_id ?? null,
      milestone: null,
      createdVia: data.created_via,
      createdViaClient: data.created_via_client,
      canEdit: data.owner_id === userId,
    };
  }
  if (task.kind === "milestone") {
    const [{ data, error }, role] = await Promise.all([
      supabase
        .from("tasks")
        .select(
          "id, user_id, title, description, due_date, status, assignee_id, created_via, created_via_client, milestone_id, milestones(id, title)",
        )
        .eq("id", task.id)
        .maybeSingle(),
      supabase.rpc("task_editable", { _kind: "milestone", _id: task.id }),
    ]);
    if (error) throw error;
    if (!data) return null;
    const milestone = data.milestones as { id: string; title: string } | null;
    return {
      space: data.user_id,
      title: data.title,
      description: data.description,
      dueDay: data.due_date,
      done: data.status === "done",
      assignee: data.assignee_id,
      milestone: milestone ? { id: milestone.id, title: milestone.title } : null,
      createdVia: data.created_via,
      createdViaClient: data.created_via_client,
      canEdit: Boolean(role.data),
    };
  }
  return null;
}

export function TaskThreadDialog({ task, onClose }: { task: TaskRef | null; onClose: () => void }) {
  const t = useTranslations("taskCollab.dialog");
  return (
    <ResponsiveDialog
      open={task !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t("title")}
      closeLabel={t("close")}
      className="w-[min(100vw-32px,560px)]"
    >
      {task && <Body key={`${task.kind}:${task.id}`} task={task} onClose={onClose} />}
    </ResponsiveDialog>
  );
}

function Body({ task, onClose }: { task: TaskRef; onClose: () => void }) {
  const t = useTranslations("taskCollab.dialog");
  const settings = useFormatSettings();
  const members = useActiveMembers();
  // The milestone opens only with the Milestones right; an assignee alone has the task here.
  const seesMilestones = useCan("milestones", "view");
  const facts = useQuery({
    queryKey: ["task-collab", "facts", task.kind, task.id],
    queryFn: async () => {
      const { data } = await createClient().auth.getUser();
      return loadFacts(task, data.user?.id ?? "");
    },
  });
  if (facts.isPending) return <p className="text-sm text-ink-muted">{t("loading")}</p>;
  if (!facts.data) return <p className="text-sm text-ink-muted">{t("gone")}</p>;
  const data = facts.data;
  const who = data.assignee
    ? (members.data?.find((member) => member.userId === data.assignee)?.name ?? t("someone"))
    : null;
  return (
    <div className="flex flex-col gap-5" data-testid="task-thread-dialog">
      <div className="flex flex-col gap-2">
        <h3 className="text-base font-semibold text-ink [overflow-wrap:anywhere]">{data.title}</h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          {data.done ? (
            <StatusPill tone="green">{t("done")}</StatusPill>
          ) : (
            <StatusPill tone="neutral">{t("open")}</StatusPill>
          )}
          {data.milestone && (
            <StatusPill tone="violet">
              <FlagIcon aria-hidden className="size-3" />
              {data.milestone.title}
            </StatusPill>
          )}
          {data.dueDay && (
            <span className="inline-flex items-center gap-1">
              <CalendarClockIcon aria-hidden className="size-3.5" />
              {t("due", { date: formatCalendarDate(data.dueDay, settings) })}
            </span>
          )}
          {who && (
            <span className="inline-flex items-center gap-1.5">
              <MemberAvatar userId={data.assignee} name={who} className="size-5 text-[9px]" />
              {who}
            </span>
          )}
          <ViaBadge via={data.createdVia} client={data.createdViaClient} />
        </div>
      </div>
      {data.description && (
        <p className="text-sm whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">
          {data.description}
        </p>
      )}
      <TaskCollabPanel
        task={task}
        space={data.space}
        assigneeId={data.assignee}
        canEdit={data.canEdit}
      />
      {data.milestone && seesMilestones && (
        <Link
          href={`/app/milniky/${data.milestone.id}?task=${task.id}`}
          onClick={onClose}
          className={buttonVariants({ variant: "secondary", className: "self-start" })}
        >
          {t("openMilestone")}
        </Link>
      )}
    </div>
  );
}

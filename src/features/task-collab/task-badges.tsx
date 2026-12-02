"use client";

import { ClipboardCheckIcon, LockIcon, MessageSquareIcon, PaperclipIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActiveMembers } from "@/features/account/active-members";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import type { TaskBadge } from "./types";

/**
 * What a task carries, next to it in a list or on the map (34.2): comments
 * with a dot when there is something new since the last visit, a paperclip
 * with files and links, "to work on" while a comment waits, and the lock of a
 * relay ("waits for: Shoot the video (Ondra)"). Nothing when there is nothing.
 */
export function TaskBadges({
  badge,
  className,
  compact = false,
  showBlocker = true,
}: {
  badge: TaskBadge;
  className?: string;
  /** The map: only icons with numbers. */
  compact?: boolean;
  showBlocker?: boolean;
}) {
  const t = useTranslations("taskCollab.badges");
  const settings = useFormatSettings();
  const members = useActiveMembers();
  const attachments = badge.files + badge.links;
  const blockerName = badge.blocker?.assignee
    ? members.data?.find((member) => member.userId === badge.blocker!.assignee)?.name
    : null;
  if (
    !badge.comments &&
    !attachments &&
    !badge.openReviews &&
    !(showBlocker && badge.blockersOpen)
  ) {
    return null;
  }
  const waitsFor = badge.blocker?.title
    ? blockerName
      ? t("waitsForWho", { title: badge.blocker.title, name: blockerName })
      : t("waitsFor", { title: badge.blocker.title })
    : t("waitsHidden");
  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted",
        className,
      )}
    >
      {showBlocker && badge.blockersOpen > 0 && (
        <span
          className="inline-flex min-w-0 items-center gap-1 text-gold"
          data-testid="task-badge-blocked"
          title={waitsFor}
        >
          <LockIcon aria-hidden className="size-3.5 shrink-0" />
          {compact ? (
            <span className="sr-only">{waitsFor}</span>
          ) : (
            <span className="truncate">{waitsFor}</span>
          )}
        </span>
      )}
      {badge.openReviews > 0 && (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-orange/40 bg-orange/10 px-1.5 text-orange"
          data-testid="task-badge-review"
          title={t("reviews", { count: badge.openReviews })}
        >
          <ClipboardCheckIcon aria-hidden className="size-3.5" />
          {compact
            ? formatNumber(badge.openReviews, {}, settings)
            : t("reviews", { count: badge.openReviews })}
        </span>
      )}
      {badge.comments > 0 && (
        <span
          className="relative inline-flex items-center gap-1"
          data-testid="task-badge-comments"
          title={
            badge.unread > 0
              ? t("commentsNew", { count: badge.comments, unread: badge.unread })
              : t("comments", { count: badge.comments })
          }
        >
          <MessageSquareIcon aria-hidden className="size-3.5" />
          <span className="tabular-nums">{formatNumber(badge.comments, {}, settings)}</span>
          {badge.unread > 0 && (
            <span
              aria-hidden
              data-testid="task-badge-unread"
              className="absolute -top-0.5 -left-0.5 size-2 rounded-full bg-pink ring-2 ring-surface"
            />
          )}
          <span className="sr-only">
            {badge.unread > 0
              ? t("commentsNew", { count: badge.comments, unread: badge.unread })
              : t("comments", { count: badge.comments })}
          </span>
        </span>
      )}
      {attachments > 0 && (
        <span
          className="inline-flex items-center gap-1"
          data-testid="task-badge-files"
          title={t("attachments", { count: attachments })}
        >
          <PaperclipIcon aria-hidden className="size-3.5" />
          <span className="tabular-nums">{formatNumber(attachments, {}, settings)}</span>
          <span className="sr-only">{t("attachments", { count: attachments })}</span>
        </span>
      )}
    </span>
  );
}

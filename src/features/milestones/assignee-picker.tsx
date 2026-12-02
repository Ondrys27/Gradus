"use client";

import type { ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import { CheckIcon, UserPlusIcon, UserXIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/avatar";
import { useActiveMembers, type ActiveMember } from "@/features/account/active-members";
import { useSession } from "@/features/account/queries";
import { cn } from "@/lib/utils";

const itemClass =
  "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-[15px] text-ink-soft outline-none select-none data-highlighted:bg-surface-hover data-highlighted:text-ink mouse:min-h-9";

/** The member a task is given to, from the space's active members (null when gone or nobody). */
export function useAssignee(assigneeId: string | null | undefined): ActiveMember | null {
  const members = useActiveMembers();
  if (!assigneeId) return null;
  return members.data?.find((member) => member.userId === assigneeId) ?? null;
}

/** The face of whoever works on a task; nothing for nobody. */
export function AssigneeFace({
  assigneeId,
  className,
}: {
  assigneeId: string | null | undefined;
  className?: string;
}) {
  const t = useTranslations("milestones.assignee");
  const member = useAssignee(assigneeId);
  if (!assigneeId) return null;
  const name = member?.name || t("formerMember");
  return (
    <span title={t("assignedTo", { name })} className={cn("inline-flex shrink-0", className)}>
      <Avatar src={member?.avatarUrl} name={name} presenceOf={assigneeId} className="size-6 text-[10px]" />
      <span className="sr-only">{t("assignedTo", { name })}</span>
    </span>
  );
}

/**
 * One click to give a task to someone (34.1): the face of the assignee (or a
 * quiet "+ person"), a menu with Me first, the active members, Nobody.
 * Without the right to change it, only the face.
 */
export function AssigneePicker({
  assigneeId,
  onChange,
  disabled,
  label,
  trigger,
  className,
}: {
  assigneeId: string | null | undefined;
  onChange: (userId: string | null) => void;
  disabled?: boolean;
  /** The task's title, for the button's name. */
  label: string;
  /** Another trigger (the bulk bar); otherwise the face. */
  trigger?: ReactNode;
  className?: string;
}) {
  const t = useTranslations("milestones.assignee");
  const { user } = useSession();
  const members = useActiveMembers(undefined, !disabled);
  const current = useAssignee(assigneeId);

  if (disabled) return <AssigneeFace assigneeId={assigneeId} className={className} />;

  const others = (members.data ?? []).filter((member) => member.userId !== user.id);
  const buttonLabel = assigneeId
    ? t("change", { title: label, name: current?.name || t("formerMember") })
    : t("assign", { title: label });

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={buttonLabel}
        title={buttonLabel}
        data-testid="task-assignee"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        className={cn(
          "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-8",
          !trigger && !assigneeId && "text-ink-muted hover:text-ink",
          className,
        )}
      >
        {trigger ??
          (assigneeId ? (
            <Avatar
              src={current?.avatarUrl}
              name={current?.name || t("formerMember")}
              presenceOf={assigneeId}
              className="size-7 text-[11px]"
            />
          ) : (
            <span className="grid size-7 place-items-center rounded-full border border-dashed border-line-strong">
              <UserPlusIcon aria-hidden className="size-3.5" />
            </span>
          ))}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" className="z-popover">
          <Menu.Popup className="max-h-80 min-w-56 overflow-y-auto rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none">
            <Menu.Item className={itemClass} onClick={() => onChange(user.id)} data-testid="assignee-me">
              <Avatar
                src={members.data?.find((m) => m.userId === user.id)?.avatarUrl}
                name={members.data?.find((m) => m.userId === user.id)?.name}
                className="size-6 text-[10px]"
              />
              <span className="flex-1">{t("me")}</span>
              {assigneeId === user.id && <CheckIcon aria-hidden className="size-4 text-teal" />}
            </Menu.Item>
            {others.map((member) => (
              <Menu.Item
                key={member.userId}
                className={itemClass}
                onClick={() => onChange(member.userId)}
                data-testid="assignee-option"
              >
                <Avatar src={member.avatarUrl} name={member.name} presenceOf={member.userId} className="size-6 text-[10px]" />
                <span className="min-w-0 flex-1 truncate">{member.name}</span>
                {assigneeId === member.userId && <CheckIcon aria-hidden className="size-4 text-teal" />}
              </Menu.Item>
            ))}
            {assigneeId && (
              <Menu.Item className={itemClass} onClick={() => onChange(null)} data-testid="assignee-nobody">
                <UserXIcon aria-hidden className="size-4" />
                {t("nobody")}
              </Menu.Item>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

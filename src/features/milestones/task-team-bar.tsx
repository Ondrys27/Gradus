"use client";

import { CheckSquareIcon, UserPlusIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useActiveMembers } from "@/features/account/active-members";
import { useSession } from "@/features/account/queries";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { openTasksByAssignee, showsTeamBar, type AssigneeFilter } from "./assignee";
import { AssigneePicker } from "./assignee-picker";
import type { Task } from "./types";

const chip =
  "flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-[10px] px-3 text-sm font-medium text-ink-muted outline-none transition-colors hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-8";

/**
 * Above the tasks of a milestone (34.1): "All · Mine · Nobody's" and a
 * person, and choosing several tasks to give them to someone at once. Hidden
 * while the account is alone in the company (`showsTeamBar`).
 */
export function TaskTeamBar({
  tasks,
  filter,
  onFilter,
  canAssign,
  selecting,
  onSelecting,
  selected,
  onAssignSelected,
}: {
  tasks: Task[];
  filter: AssigneeFilter;
  onFilter: (filter: AssigneeFilter) => void;
  canAssign: boolean;
  selecting: boolean;
  onSelecting: (on: boolean) => void;
  selected: number;
  onAssignSelected: (userId: string | null) => void;
}) {
  const t = useTranslations("milestones.team");
  const settings = useFormatSettings();
  const { user } = useSession();
  const members = useActiveMembers();
  const counts = openTasksByAssignee(tasks);
  const people = (members.data ?? []).filter((member) => member.userId !== user.id);
  const anyAssigned = tasks.some((task) => task.assignee_id);
  if (!anyAssigned && !canAssign) return null;
  if (!showsTeamBar(tasks, filter, user.id, people.length)) return null;

  const options = [
    { key: "all", filter: { kind: "all" } as const, label: t("all") },
    { key: "mine", filter: { kind: "mine" } as const, label: t("mine") },
    { key: "nobody", filter: { kind: "nobody" } as const, label: t("nobody") },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-testid="task-team-bar">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={t("filterLabel")}
          className="flex rounded-xl border border-line bg-canvas-deep/40 p-0.5"
        >
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={filter.kind === option.filter.kind}
              onClick={() => onFilter(option.filter)}
              data-testid={`task-filter-${option.key}`}
              className={cn(chip, filter.kind === option.filter.kind && "bg-surface-hover text-ink shadow-glow")}
            >
              {option.label}
              {option.key === "mine" && (counts.get(user.id) ?? 0) > 0 && (
                <span className="ml-1.5 text-xs text-ink-muted tabular-nums">
                  {formatNumber(counts.get(user.id) ?? 0, {}, settings)}
                </span>
              )}
            </button>
          ))}
        </div>
        {people.length > 0 && (
          <select
            aria-label={t("personLabel")}
            className={cn("field h-11 w-auto cursor-pointer py-0 text-sm mouse:h-9", filter.kind === "person" && "border-violet")}
            value={filter.kind === "person" ? filter.userId : ""}
            onChange={(event) =>
              onFilter(event.target.value ? { kind: "person", userId: event.target.value } : { kind: "all" })
            }
            data-testid="task-filter-person"
          >
            <option value="">{t("byPerson")}</option>
            {people.map((person) => (
              <option key={person.userId} value={person.userId}>
                {(counts.get(person.userId) ?? 0) > 0
                  ? t("personCount", { name: person.name, count: counts.get(person.userId) ?? 0 })
                  : person.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {canAssign &&
        (selecting ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-ink-soft tabular-nums" aria-live="polite">
              {t("selected", { count: selected })}
            </span>
            {selected > 0 && (
              <AssigneePicker
                assigneeId={null}
                label={t("selectedTasks", { count: selected })}
                onChange={onAssignSelected}
                className="w-auto rounded-xl mouse:w-auto"
                trigger={
                  <span className="flex h-11 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-medium text-ink hover:bg-surface-hover mouse:h-8">
                    <UserPlusIcon aria-hidden className="size-4" />
                    {t("assignSelected")}
                  </span>
                }
              />
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("stopSelecting")}
              title={t("stopSelecting")}
              onClick={() => onSelecting(false)}
            >
              <XIcon aria-hidden />
            </Button>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onSelecting(true)}
            data-testid="task-select-start"
            className="h-11 rounded-xl px-3 mouse:h-8"
          >
            <CheckSquareIcon aria-hidden data-icon="inline-start" />
            {t("select")}
          </Button>
        ))}
    </div>
  );
}

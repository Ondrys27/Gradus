"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormAlert } from "@/components/ui/form-alert";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { MemberAvatar } from "@/features/account/member-avatar";
import { useAssignees } from "@/features/crm-tasks/queries";
import { useAssigneeName } from "@/features/crm-tasks/use-assignee-name";
import { useFreshOnOpen } from "@/features/milestones/use-fresh-on-open";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { PEOPLE_LIMIT } from "./ops";

export type AssignMode = "assign" | "unassign" | "owner";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: AssignMode;
  /** How many contacts the action touches. */
  count: number;
  /** Ticked at the start (the people a single contact has, its owner). */
  initial?: string[];
  /** One contact's people: unticking everyone is a valid answer. */
  allowEmpty?: boolean;
  pending: boolean;
  failed: boolean;
  /** People to give to or take from (null = from everyone), or the one new owner. */
  onConfirm: (people: string[] | null) => void;
};

/**
 * "Assign…", "Remove assignment" and "Change owner" (36.1): the members of
 * the company with their faces. Assigning ticks several, the owner is one,
 * taking away is from everyone or from the ticked.
 */
export function AssignDialog(props: Props) {
  const t = useTranslations("contacts.assign");
  const generation = useFreshOnOpen(props.open);
  const settings = useFormatSettings();
  const count = formatNumber(props.count, {}, settings);
  return (
    <ResponsiveDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t(`${props.mode}.title`, { count: props.count, shown: count })}
      closeLabel={t("close")}
      className="w-[min(100vw-32px,460px)]"
    >
      <Picker key={generation} {...props} />
    </ResponsiveDialog>
  );
}

function Picker({ mode, count, initial, allowEmpty, pending, failed, onConfirm, onOpenChange }: Props) {
  const t = useTranslations("contacts.assign");
  const settings = useFormatSettings();
  const assignees = useAssignees();
  const nameOf = useAssigneeName();
  const [chosen, setChosen] = useState<string[]>(() =>
    mode === "owner" ? (initial ?? []).slice(0, 1) : (initial ?? []),
  );
  const [fromEveryone, setFromEveryone] = useState(mode === "unassign");
  const people = assignees.data ?? [];

  function toggle(id: string, on: boolean) {
    if (mode === "owner") {
      setChosen(on ? [id] : []);
      return;
    }
    setFromEveryone(false);
    setChosen((current) =>
      on ? [...current, id].slice(0, PEOPLE_LIMIT) : current.filter((other) => other !== id),
    );
  }

  const ready =
    mode === "unassign" ? fromEveryone || chosen.length > 0 : chosen.length > 0 || Boolean(allowEmpty);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">
        {t(`${mode}.description`, { count, shown: formatNumber(count, {}, settings) })}
      </p>
      {mode === "unassign" && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink mouse:min-h-9">
          <Checkbox
            checked={fromEveryone}
            onCheckedChange={(on) => {
              setFromEveryone(on);
              if (on) setChosen([]);
            }}
          />
          {t("unassign.everyone")}
        </label>
      )}
      <ul
        role={mode === "owner" ? "radiogroup" : "group"}
        aria-label={t(`${mode}.people`)}
        className="flex max-h-[45dvh] flex-col gap-0.5 overflow-y-auto"
        data-testid="assign-people"
      >
        {people.map((person) => {
          const on = chosen.includes(person.userId);
          return (
            <li key={person.userId}>
              <label
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 text-sm mouse:min-h-10",
                  on ? "bg-violet/10 text-ink" : "text-ink-soft hover:bg-surface-hover",
                )}
              >
                <Checkbox
                  checked={on}
                  aria-label={nameOf(person.userId)}
                  onCheckedChange={(next) => toggle(person.userId, next)}
                />
                <MemberAvatar
                  userId={person.userId}
                  name={nameOf(person.userId)}
                  className="size-7 text-[11px]"
                />
                <span className="min-w-0 truncate">{nameOf(person.userId)}</span>
                {person.isOwner && <span className="ml-auto text-xs text-ink-muted">{t("ownerHint")}</span>}
              </label>
            </li>
          );
        })}
      </ul>
      {failed && <FormAlert>{t("failed")}</FormAlert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
        <Button
          disabled={!ready || pending}
          data-testid="assign-confirm"
          onClick={() => onConfirm(mode === "unassign" && fromEveryone ? null : chosen)}
        >
          {t(`${mode}.confirm`, { count })}
        </Button>
      </div>
    </div>
  );
}

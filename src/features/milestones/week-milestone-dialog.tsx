"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { addDays } from "date-fns";
import {
  formatCalendarDate,
  formatDayMonth,
  isoDateToLocal,
  localToIsoDate,
  todayIsoDate,
} from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { useCreateWeekMilestone, usePreviousWeekMilestone } from "./queries";
import { TITLE_MAX } from "./schemas";
import { previousWeek, weekOf, type WeekDraft } from "./week-milestone";
import type { Milestone } from "./types";

/** "Týden 49 (30. 11.–6. 12.)" in the settings' number style. */
export function useWeekTitle() {
  const t = useTranslations("milestones.week");
  const settings = useFormatSettings();
  return (week: WeekDraft) =>
    t("title", {
      week: week.week,
      from: formatDayMonth(week.start, settings),
      to: formatDayMonth(week.end, settings),
    });
}

/**
 * "New milestone → Week" (34.1): this week's (or next week's) milestone with
 * its name and Sunday filled in, optionally with last week's unfinished tasks.
 */
export function WeekMilestoneDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (milestone: Milestone) => void;
}) {
  const t = useTranslations("milestones.week");
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={t("dialogTitle")} closeLabel={t("close")}>
      {open && <WeekFields onDone={() => onOpenChange(false)} onCreated={onCreated} />}
    </ResponsiveDialog>
  );
}

function WeekFields({ onDone, onCreated }: { onDone: () => void; onCreated: (m: Milestone) => void }) {
  const t = useTranslations("milestones.week");
  const settings = useFormatSettings();
  const titleOf = useWeekTitle();
  const thisWeek = useMemo(() => weekOf(todayIsoDate(settings)), [settings]);
  const nextWeek = useMemo(
    () => weekOf(localToIsoDate(addDays(isoDateToLocal(thisWeek.start), 7))),
    [thisWeek],
  );
  const [which, setWhich] = useState<"this" | "next">("this");
  const week = which === "this" ? thisWeek : nextWeek;
  const [title, setTitle] = useState<string | null>(null);
  const shownTitle = title ?? titleOf(week);
  const previous = usePreviousWeekMilestone(previousWeek(week).start);
  const [copy, setCopy] = useState(true);
  const create = useCreateWeekMilestone();
  const canCopy = !!previous.data && previous.data.open > 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const name = shownTitle.trim().slice(0, TITLE_MAX);
    if (!name) return;
    const result = await create
      .mutateAsync({ week, title: name, copyFrom: canCopy && copy ? previous.data!.id : null })
      .catch(() => null);
    if (!result) return;
    onDone();
    onCreated(result.milestone);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" data-testid="week-milestone-form">
      <div role="group" aria-label={t("whichLabel")} className="flex rounded-xl border border-line bg-canvas-deep/40 p-0.5">
        {(["this", "next"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={which === key}
            onClick={() => {
              setWhich(key);
              setTitle(null);
            }}
            className={cn(
              "flex h-11 flex-1 cursor-pointer items-center justify-center rounded-[10px] text-sm font-medium text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-9",
              which === key && "bg-surface-hover text-ink shadow-glow",
            )}
          >
            {t(key === "this" ? "thisWeek" : "nextWeek")}
          </button>
        ))}
      </div>
      <FormField id="week-title" label={t("name")}>
        <Input
          id="week-title"
          value={shownTitle}
          maxLength={TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)}
          data-testid="week-title"
        />
      </FormField>
      <p className="text-sm text-ink-soft">
        {t("target", { date: formatCalendarDate(week.end, settings) })}
      </p>
      {canCopy && (
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink-soft">
          <Checkbox checked={copy} onCheckedChange={(value) => setCopy(value === true)} data-testid="week-copy" />
          <span>{t("copy", { count: previous.data!.open, title: previous.data!.title })}</span>
        </label>
      )}
      {create.isError && <FormAlert>{t("failed")}</FormAlert>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={create.isPending} data-testid="week-create">
          {t("create")}
        </Button>
      </div>
    </form>
  );
}

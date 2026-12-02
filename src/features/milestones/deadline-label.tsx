"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { formatCalendarDate, type IsoDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { deadlineState } from "./week-milestone";

/**
 * A milestone's target date (34.1): "Do 7. 12. · zbývají 4 dny", red once it
 * has passed ("Po termínu od 7. 12."); a finished one only shows the date.
 */
export function DeadlineLabel({
  date,
  today,
  finished = false,
  icon,
  className,
}: {
  date: IsoDate;
  today: IsoDate;
  finished?: boolean;
  icon?: ReactNode;
  className?: string;
}) {
  const t = useTranslations("milestones.card");
  const settings = useFormatSettings();
  const state = deadlineState(date, today, finished);
  const shown = formatCalendarDate(date, settings);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-ink-muted",
        state.kind === "overdue" && "text-pink",
        className,
      )}
      data-testid="milestone-deadline"
    >
      {icon}
      {state.kind === "overdue"
        ? t("overdue", { date: shown })
        : state.kind === "left"
          ? t("dueLeft", { date: shown, days: state.days })
          : t("due", { date: shown })}
    </span>
  );
}

"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { track } from "@/lib/analytics/client";
import { createClient } from "@/lib/supabase/client";
import { openReviewCount } from "./ops";
import { useResolveAll } from "./queries";
import type { TaskRef } from "./types";

/**
 * "The comments are handled?" (34.2): a task with a comment that still asks
 * for work is not ticked off without saying so. `guard(task, proceed)` checks
 * the database (not a cached count), asks when something waits, marks those
 * comments resolved and then proceeds; with nothing waiting it proceeds at
 * once. Render `dialog` once next to the list that uses it.
 */
export function useReviewGate(): {
  guard: (task: TaskRef, proceed: () => void) => void;
  dialog: ReactNode;
} {
  const t = useTranslations("taskCollab.reviewGate");
  const resolveAll = useResolveAll();
  const [asking, setAsking] = useState<{ task: TaskRef; open: number } | null>(null);
  const pending = useRef<(() => void) | null>(null);

  const guard = useCallback((task: TaskRef, proceed: () => void) => {
    void openReviewCount(createClient(), task)
      .catch(() => 0)
      .then((open) => {
        if (open <= 0) {
          proceed();
          return;
        }
        pending.current = proceed;
        setAsking({ task, open });
      });
  }, []);

  const dialog = (
    <ConfirmDialog
      open={asking !== null}
      onOpenChange={(open) => {
        if (open || !asking) return;
        track("task_review_gate", {
          kind: asking.task.kind,
          open: Math.min(asking.open, 100),
          choice: "cancel",
        });
        setAsking(null);
        pending.current = null;
      }}
      title={t("title")}
      description={t("description", { count: asking?.open ?? 0 })}
      confirmLabel={t("confirm")}
      cancelLabel={t("cancel")}
      closeLabel={t("cancel")}
      pending={resolveAll.isPending}
      error={resolveAll.isError ? t("failed") : null}
      onConfirm={() => {
        if (!asking) return;
        const proceed = pending.current;
        resolveAll.mutate(asking.task, {
          onSuccess: () => {
            track("task_review_gate", {
              kind: asking.task.kind,
              open: Math.min(asking.open, 100),
              choice: "resolve",
            });
            setAsking(null);
            pending.current = null;
            proceed?.();
          },
        });
      }}
    />
  );
  return { guard, dialog };
}

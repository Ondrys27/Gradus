"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { SNOOZE_DAYS } from "../health-issues";
import { snoozeHealthIssue } from "../server/health-issue-actions";

/** Snooze a problem for a week or a month, or take the snooze back. */
export function SnoozeButtons({ id, snoozed }: { id: string; snoozed: boolean }) {
  const t = useTranslations("admin.health.issues");
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function snooze(days: number) {
    setFailed(false);
    startTransition(async () => {
      const result = await snoozeHealthIssue(id, days).catch(() => ({ ok: false }) as const);
      if (!result.ok) return setFailed(true);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {snoozed ? (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => snooze(0)}>
            {t("unsnooze")}
          </Button>
        ) : (
          SNOOZE_DAYS.map((days) => (
            <Button key={days} type="button" size="sm" variant="outline" disabled={pending} onClick={() => snooze(days)}>
              {t("snooze", { days })}
            </Button>
          ))
        )}
      </div>
      {failed && <FormAlert>{t("snoozeFailed")}</FormAlert>}
    </div>
  );
}

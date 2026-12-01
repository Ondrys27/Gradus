"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { feedbackRulesSchema, type FeedbackRules } from "@/features/dashboard/feedback-gate";
import { saveFeedbackRules } from "../server/feedback-rules-actions";

const FIELDS = [
  { key: "min_account_days", max: 365 },
  { key: "min_active_days", max: 30 },
  { key: "min_records", max: 100 },
  { key: "interval_days", max: 365 },
  { key: "settle_seconds", max: 3600 },
] as const satisfies ReadonlyArray<{ key: keyof FeedbackRules; max: number }>;

/** When the app may ask someone for their opinion (32.3); a limited admin reads it. */
export function FeedbackRulesForm({ rules, readOnly }: { rules: FeedbackRules; readOnly: boolean }) {
  const t = useTranslations("admin.ai.feedback");
  const [values, setValues] = useState<Record<keyof FeedbackRules, string>>(
    () => Object.fromEntries(FIELDS.map(({ key }) => [key, String(rules[key])])) as Record<keyof FeedbackRules, string>,
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      id="zadosti-o-nazor"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        const parsed = feedbackRulesSchema.safeParse(
          Object.fromEntries(FIELDS.map(({ key }) => [key, Number(values[key])])),
        );
        if (!parsed.success) return setError(t("invalid"));
        if (!window.confirm(t("confirm"))) return;
        start(async () => {
          const result = await saveFeedbackRules(parsed.data);
          if (!result.ok) setError(t(result.error === "invalid" ? "invalid" : "failed"));
          else {
            setError(null);
            setSaved(true);
          }
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map(({ key, max }) => (
          <label key={key} className="flex flex-col gap-1.5 text-sm text-ink-soft">
            {t(`fields.${key}`)}
            <Input
              type="number"
              inputMode="numeric"
              min={key === "interval_days" ? 1 : 0}
              max={max}
              step={1}
              value={values[key]}
              disabled={readOnly || pending}
              data-testid={`feedback-rule-${key}`}
              onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
            />
          </label>
        ))}
      </div>
      {readOnly ? (
        <p className="text-xs text-ink-muted">{t("readOnly")}</p>
      ) : (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {t("save")}
          </Button>
          {saved && (
            <span role="status" className="text-sm text-green">
              {t("saved")}
            </span>
          )}
        </div>
      )}
      {error && <FormAlert>{error}</FormAlert>}
    </form>
  );
}

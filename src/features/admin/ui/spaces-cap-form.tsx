"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { OWNED_SPACES_CAP_MAX, OWNED_SPACES_CAP_MIN, validOwnedSpacesCap } from "../spaces-cap";
import { saveOwnedSpacesCap } from "../server/spaces-cap-actions";

/** Own companies per account (38.1); a limited admin reads it. */
export function SpacesCapForm({ max, readOnly }: { max: number; readOnly: boolean }) {
  const t = useTranslations("admin.plans.spacesCap");
  const [value, setValue] = useState(String(max));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const parsed = Number(value);
  return (
    <form
      id="vlastni-firmy"
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        if (!validOwnedSpacesCap(parsed)) {
          return setError(t("invalid", { min: OWNED_SPACES_CAP_MIN, max: OWNED_SPACES_CAP_MAX }));
        }
        if (!window.confirm(t("confirm", { max: parsed }))) return;
        start(async () => {
          const result = await saveOwnedSpacesCap(parsed);
          if (!result.ok) setError(t(result.error === "forbidden" ? "forbidden" : "failed"));
          else {
            setError(null);
            setSaved(true);
          }
        });
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm text-ink-soft sm:max-w-xs">
        {t("label")}
        <Input
          type="number"
          inputMode="numeric"
          min={OWNED_SPACES_CAP_MIN}
          max={OWNED_SPACES_CAP_MAX}
          value={value}
          disabled={readOnly || pending}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      {readOnly ? (
        <p className="text-xs text-ink-muted">{t("readOnly")}</p>
      ) : (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {t("save")}
          </Button>
          {saved && <span className="text-xs text-green">{t("saved")}</span>}
        </div>
      )}
      {error && <FormAlert>{error}</FormAlert>}
    </form>
  );
}

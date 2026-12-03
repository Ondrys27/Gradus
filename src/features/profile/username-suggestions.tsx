"use client";

import { useTranslations } from "next-intl";
import { useUsernameSuggestions } from "./username-queries";

/** "Try: @a · @b · @c" under a taken name; a click puts the name in the field. */
export function UsernameSuggestions({
  value,
  enabled,
  onPick,
}: {
  value: string;
  enabled: boolean;
  onPick: (name: string) => void;
}) {
  const t = useTranslations("profile.details.username");
  const names = useUsernameSuggestions(value, enabled);
  if (names.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="username-suggestions">
      <span className="text-xs text-ink-muted">{t("suggestions")}</span>
      {names.map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => onPick(name)}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line-strong px-3 text-sm text-ink-soft transition-colors hover:border-violet hover:text-ink focus-visible:outline-2 focus-visible:outline-violet mouse:min-h-8"
        >
          @{name}
        </button>
      ))}
    </div>
  );
}

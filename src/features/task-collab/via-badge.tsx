"use client";

import { PlugZapIcon, SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { originOf } from "./types";

/**
 * Where a record came from (34.2), quietly: "through Grady" or "through
 * Claude" (the connected client's name). Nothing for what was made in the
 * app. `compact` shows only the icon (with the words as its name).
 */
export function ViaBadge({
  via,
  client,
  compact = false,
  className,
}: {
  via: string | null | undefined;
  client?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const t = useTranslations("taskCollab.via");
  const origin = originOf(via);
  if (origin === "app") return null;
  const label = origin === "grady" ? t("grady") : t("mcp", { client: client?.trim() || "Claude" });
  const Icon = origin === "grady" ? SparklesIcon : PlugZapIcon;
  return (
    <span
      title={label}
      aria-label={compact ? label : undefined}
      role={compact ? "img" : undefined}
      data-testid="via-badge"
      data-via={origin}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs text-ink-muted",
        compact ? "" : "rounded-full border border-line px-1.5 py-0.5",
        className,
      )}
    >
      <Icon
        aria-hidden
        className={cn("size-3.5", origin === "grady" ? "text-violet" : "text-teal")}
      />
      {!compact && label}
    </span>
  );
}

/** "made by Váša through Claude": the person and how, for a record's history. */
export function useViaText() {
  const t = useTranslations("taskCollab.via");
  return (via: string | null | undefined, client?: string | null): string | null => {
    const origin = originOf(via);
    if (origin === "app") return null;
    return origin === "grady" ? t("grady") : t("mcp", { client: client?.trim() || "Claude" });
  };
}

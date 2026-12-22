"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { formatDateTime } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { countBranch, type RemovedBranch } from "./removed-branches";

/** Branches taken out of this map in the last 30 days, each with Restore. */
export function RemovedBranchesDialog({
  open,
  onOpenChange,
  items,
  onRestore,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly RemovedBranch[];
  onRestore: (item: RemovedBranch) => void;
}) {
  const t = useTranslations("notes.map.removed");
  const settings = useFormatSettings();
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={t("title")} closeLabel={t("close")}>
      <div className="flex flex-col gap-3" data-testid="note-map-removed">
        <p className="text-sm text-ink-soft">{t("hint")}</p>
        {items.length === 0 ? (
          <p className="text-sm text-ink-muted">{t("empty")}</p>
        ) : (
          <ul className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
            {items.map((item) => (
              <li
                key={`${item.at}-${item.branch.id}`}
                className="flex min-h-11 items-center gap-3 rounded-xl border border-line px-3 py-1.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {item.branch.title || t("untitled")}
                  </span>
                  <span className="block truncate text-xs text-ink-muted">
                    {t("meta", { count: countBranch(item.branch), when: formatDateTime(new Date(item.at), settings) })}
                  </span>
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => onRestore(item)} data-testid="note-map-restore">
                  {t("restore")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ResponsiveDialog>
  );
}

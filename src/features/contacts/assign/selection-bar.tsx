"use client";

import { useState } from "react";
import { UserMinusIcon, UserPlusIcon, UserRoundCogIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { AssignDialog, type AssignMode } from "./assign-dialog";
import { fetchFilteredIds, useAssignContacts, type ListScopeFilter } from "./queries";
import { offerAllByFilter, selectionCount, type Selection } from "./selection";

/**
 * Above the contact table while rows are picked (36.1, the owner of the
 * company): how many, "Select all N by the filter", and Assign… · Remove
 * assignment · Change owner. Never floating in a corner (Grady has the
 * right one), it sticks to the top of the list.
 */
export function SelectionBar({
  selection,
  shown,
  total,
  filter,
  onSelectAll,
  onClear,
}: {
  selection: Selection;
  shown: string[];
  total: number | null;
  filter: ListScopeFilter;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  const t = useTranslations("contacts.assign");
  const settings = useFormatSettings();
  const workspaceId = useWorkspaceId();
  const assign = useAssignContacts();
  const [mode, setMode] = useState<AssignMode | null>(null);
  const [done, setDone] = useState<{ mode: AssignMode; count: number } | null>(null);
  const count = selectionCount(selection, total);
  const show = (value: number) => formatNumber(value, {}, settings);

  if (count === 0 && !done) return null;

  async function run(people: string[] | null) {
    if (!mode) return;
    const contactIds = selection.all
      ? await fetchFilteredIds(workspaceId, filter)
      : [...selection.ids];
    const action =
      mode === "assign"
        ? ({ kind: "assign", people: people ?? [] } as const)
        : mode === "unassign"
          ? ({ kind: "unassign", people } as const)
          : ({ kind: "owner", ownerId: people?.[0] ?? "" } as const);
    try {
      const changed = await assign.mutateAsync({
        action,
        contactIds,
        where: "contacts",
        byFilter: selection.all,
      });
      setDone({ mode, count: changed });
      setMode(null);
      onClear();
    } catch {
      // The dialog says it failed.
    }
  }

  return (
    <>
      <div
        role="region"
        aria-label={t("bar.label")}
        data-testid="contact-selection-bar"
        className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-card border border-violet/40 bg-surface px-3 py-2 shadow-popover"
      >
        {count > 0 ? (
          <>
            <span className="text-sm font-medium text-ink" aria-live="polite">
              {t("bar.selected", { count, shown: show(count) })}
            </span>
            {offerAllByFilter(selection, shown, total) && total !== null && (
              <Button size="sm" variant="ghost" onClick={onSelectAll} data-testid="contact-select-all">
                {t("bar.selectAll", { shown: show(total) })}
              </Button>
            )}
            <span className="ml-auto flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => setMode("assign")} data-testid="contact-assign-open">
                <UserPlusIcon aria-hidden data-icon="inline-start" />
                {t("bar.assign")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMode("unassign")}>
                <UserMinusIcon aria-hidden data-icon="inline-start" />
                {t("bar.unassign")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMode("owner")}>
                <UserRoundCogIcon aria-hidden data-icon="inline-start" />
                {t("bar.owner")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={t("bar.clear")}
                title={t("bar.clear")}
                onClick={onClear}
              >
                <XIcon aria-hidden />
              </Button>
            </span>
          </>
        ) : (
          done && (
            <>
              <span role="status" className="text-sm text-green">
                {t(`done.${done.mode}`, { count: done.count, shown: show(done.count) })}
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                aria-label={t("bar.clear")}
                title={t("bar.clear")}
                onClick={() => setDone(null)}
              >
                <XIcon aria-hidden />
              </Button>
            </>
          )
        )}
      </div>
      <AssignDialog
        open={mode !== null}
        onOpenChange={(open) => {
          if (!open) setMode(null);
        }}
        mode={mode ?? "assign"}
        count={count}
        pending={assign.isPending}
        failed={assign.isError}
        onConfirm={(people) => void run(people)}
      />
    </>
  );
}

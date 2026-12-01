"use client";

import { useTranslations } from "next-intl";
import { FormAlert } from "@/components/ui/form-alert";
import { GlowCard } from "@/components/ui/glow-card";
import { Skeleton } from "@/components/ui/skeleton";
import { track } from "@/lib/analytics/client";
import { sectionMode, type AccessValue } from "../data-scope";
import { PermissionsEditor } from "../permissions-editor";
import { GRANT_SECTIONS, type PermissionTemplate } from "../permissions-catalog";
import { useStartPreview } from "../preview/start-preview";
import { useSaveWorkerAccess, useWorkerGrants, useWorkerScope } from "../queries";
import { AccessRequestBanner } from "./access-request-banner";
import type { DashboardViewer, DashboardWorker } from "./types";

/**
 * What the person may do and which records they see. The owner switches it,
 * every switch saving at once (the worker's app follows without signing out,
 * the database at the next query); the person sees their own rights without
 * switches. "View as …" opens the app through their eyes.
 */
export function RightsTab({
  worker,
  viewer,
  requestedSection,
}: {
  worker: DashboardWorker;
  viewer: DashboardViewer;
  /** A section the person asked for (from the bell): offered with one click. */
  requestedSection?: string | null;
}) {
  const t = useTranslations("workers.permissions");
  const owner = viewer === "owner";
  const grants = useWorkerGrants(worker.id, owner || viewer === "self");
  const scope = useWorkerScope(worker.id, owner || viewer === "self");
  const save = useSaveWorkerAccess(worker.id);
  const preview = useStartPreview();
  const ended = worker.status === "inactive";
  const value: AccessValue | null =
    grants.data && scope.data ? { grants: grants.data, scope: scope.data } : null;
  const firstName = worker.firstName?.trim() || worker.name.split(" ")[0] || worker.name;

  function change(next: AccessValue, template?: PermissionTemplate) {
    if (!value) return;
    for (const section of GRANT_SECTIONS) {
      const before = sectionMode(value, section);
      const after = sectionMode(next, section);
      if (before !== after && after !== "selected" && !template) {
        track("worker_section_mode_set", { section, mode: after });
      }
    }
    save.mutate({ value: next, template, before: value });
  }

  return (
    <div className="flex flex-col gap-4">
      {owner && value && requestedSection && !ended && (
        <AccessRequestBanner
          worker={worker}
          section={requestedSection}
          value={value}
        />
      )}
      <GlowCard
        interactive={false}
        className="flex flex-col gap-3"
        data-testid="worker-rights"
        data-tutorial="worker-rights"
      >
        {ended && <p className="text-sm text-ink-muted">{t("endedHint")}</p>}
        {grants.isError || scope.isError ? (
          <FormAlert>{t("loadFailed")}</FormAlert>
        ) : !value ? (
          <Skeleton className="h-96 rounded-xl" />
        ) : (
          <PermissionsEditor
            value={value}
            readOnly={!owner}
            disabled={ended}
            onChange={change}
            personName={owner ? firstName : null}
            hint={owner ? t("liveHint") : t("ownHint")}
            onPreview={
              owner && !ended
                ? () => preview({ workerId: worker.id, userId: worker.userId, name: firstName })
                : undefined
            }
          />
        )}
        {save.isError && <FormAlert>{t("saveFailed")}</FormAlert>}
      </GlowCard>
    </div>
  );
}

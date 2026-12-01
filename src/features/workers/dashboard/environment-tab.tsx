"use client";

import { useMemo } from "react";
import Link from "next/link";
import { LayoutDashboardIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { GlowCard } from "@/components/ui/glow-card";
import { Skeleton } from "@/components/ui/skeleton";
import { bottomNavKeysFor, navItemsFor } from "@/components/layout/nav-items";
import { EMPTY_NAV_PREFS } from "@/components/layout/nav-prefs";
import { navAccessOf } from "@/components/layout/use-nav";
import { useSession } from "@/features/account/queries";
import { workspaceFor } from "@/features/account/workspace";
import { MenuEditor } from "@/features/settings/menu-settings";
import { COMPANY_PATH } from "@/lib/routes";
import { cn } from "@/lib/utils";
import {
  useSaveWorkerNavDefault,
  useWorkerNavDefault,
} from "../environment/nav-default-queries";
import { useWorkerGrants } from "../queries";
import type { DashboardWorker } from "./types";
import { WorkerWidgetsCard } from "./widgets-card";

/**
 * "Their environment" (32.1, owner only): how the person's app looks before
 * they change it themselves — the dashboard they start on (edited in Company
 * → Dashboards), the widgets they may use, and the menu: by groups or in one
 * order of the owner's making, pins and hidden sections, among the sections
 * their rights open. Once the person
 * changes their own menu or dashboard, theirs wins.
 */
export function EnvironmentTab({ worker }: { worker: DashboardWorker }) {
  const t = useTranslations("workers.dashboard.environment");
  const { user } = useSession();
  const grants = useWorkerGrants(worker.id);
  const nav = useWorkerNavDefault(worker.id);
  const saveNav = useSaveWorkerNavDefault(worker.id);
  const ended = worker.status === "inactive";
  const access = useMemo(
    () =>
      grants.data
        ? navAccessOf(workspaceFor(user.id, { id: worker.id, ownerId: user.id }, grants.data))
        : null,
    [grants.data, user.id, worker.id],
  );
  const items = useMemo(() => (grants.data && access ? navItemsFor(access) : []), [grants.data, access]);

  return (
    <div className="flex flex-col gap-4" data-testid="worker-environment">
      <GlowCard interactive={false} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold text-ink">{t("dashboardTitle")}</h3>
          <p className="text-sm text-ink-soft">{t("dashboardDescription")}</p>
        </div>
        <Link
          href={`${COMPANY_PATH}?tab=dashboards&target=${encodeURIComponent(`worker:${worker.id}`)}`}
          prefetch={false}
          data-testid="worker-environment-dashboard"
          className={cn(buttonVariants({ variant: "outline" }), "self-start")}
        >
          <LayoutDashboardIcon aria-hidden data-icon="inline-start" />
          {t("dashboardOpen")}
        </Link>
      </GlowCard>

      {grants.data && (
        <WorkerWidgetsCard workerId={worker.id} grants={grants.data} disabled={ended} />
      )}

      <GlowCard interactive={false} className="flex flex-col gap-3" data-testid="worker-environment-menu">
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold text-ink">{t("menuTitle")}</h3>
          <p className="text-sm text-ink-soft">{t("menuDescription")}</p>
        </div>
        {grants.isError || nav.isError ? (
          <FormAlert>{t("loadFailed")}</FormAlert>
        ) : !grants.data || nav.data === undefined ? (
          <Skeleton className="h-64 rounded-xl" />
        ) : (
          <MenuEditor
            items={items}
            prefs={nav.data ?? EMPTY_NAV_PREFS}
            barDefaults={bottomNavKeysFor(access)}
            onChange={(next) => saveNav.mutate(next)}
            disabled={ended}
            tutorial="worker-environment-menu"
          />
        )}
        {saveNav.isError && <FormAlert>{t("saveFailed")}</FormAlert>}
      </GlowCard>
    </div>
  );
}

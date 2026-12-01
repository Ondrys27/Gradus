"use client";

import { useMemo, useState } from "react";
import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useProfile, useSession } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useLinkOptions } from "../dashboard/rewards-tab";
import type { DashboardWorker } from "../dashboard/types";
import { AddRewardDialog } from "./entry-dialogs";
import { PayoutsPanel } from "./payouts-panel";
import { PlanCard } from "./plan-card";
import { useRewardPlan, useRewardTotals } from "./queries";
import { RewardsTiles } from "./rewards-tiles";
import { WorkTable } from "./work-table";

/**
 * The owner as a person of the rewards (32.3): the same plan, rules, manual
 * rewards and payouts as a worker's, under the owner's own id. Without a
 * plan nothing is paid and nothing changes; a payout to the owner is booked
 * in Finance as the owner's draw. Only the owner of the space sees it.
 */
export function useOwnerPerson(): DashboardWorker {
  const { user } = useSession();
  const profile = useProfile();
  const t = useTranslations("workers.rewardPlan.owner");
  return useMemo(
    () => ({
      id: user.id,
      name: t("you"),
      firstName: null,
      lastName: null,
      email: null,
      phone: null,
      jobTitle: null,
      description: null,
      avatarUrl: profile.avatar_url ?? null,
      status: "active",
      managerId: null,
      userId: user.id,
      createdAt: profile.created_at,
      canEdit: false,
      isSelf: true,
    }),
    [user.id, profile.avatar_url, profile.created_at, t],
  );
}

export function OwnerRewardsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("workers.rewardPlan");
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("owner.title")}
      closeLabel={t("owner.close")}
      className="w-[min(100vw-32px,960px)]"
    >
      {open && <OwnerRewards />}
    </ResponsiveDialog>
  );
}

function OwnerRewards() {
  const t = useTranslations("workers.rewardPlan");
  const settings = useFormatSettings();
  const workspace = useWorkspace();
  const owner = useOwnerPerson();
  const plan = useRewardPlan(owner.id);
  const totals = useRewardTotals(owner.id);
  const [adding, setAdding] = useState(false);
  const links = useLinkOptions(owner, adding);
  const currency = plan.data?.currency ?? settings.currency;
  const canChange = !workspace.readOnly && !workspace.preview;

  return (
    <div className="flex flex-col gap-5" data-testid="owner-rewards">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-sm text-ink-soft">{t("owner.intro")}</p>
        {canChange && (
          <Button onClick={() => setAdding(true)} data-testid="owner-reward-add">
            <PlusIcon aria-hidden data-icon="inline-start" />
            {t("add.button")}
          </Button>
        )}
      </div>
      <RewardsTiles totals={totals.data} isError={totals.isError} currency={currency} />
      <PlanCard workerId={owner.id} editable readOnly={!canChange} />
      <WorkTable worker={owner} canReview={canChange} />
      <PayoutsPanel workerId={owner.id} name={owner.name} canPay={canChange} />
      <AddRewardDialog open={adding} onOpenChange={setAdding} workerId={owner.id} currency={currency} links={links} />
    </div>
  );
}

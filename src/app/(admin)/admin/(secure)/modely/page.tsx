import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { adminCan } from "@/features/admin/roles";
import { logAdminAction } from "@/features/admin/server/audit";
import { requireAdmin } from "@/features/admin/server/guard";
import { adminQuery } from "@/features/admin/server/metrics-data";
import { AdminPageHeader } from "@/features/admin/ui/admin-page";
import { CardSkeleton } from "@/features/admin/ui/blocks";
import { ModelPriceCard, ModelsCard } from "@/features/admin/ui/models-section";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.models");
  return { title: t("title") };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Modely AI (step 32.4): which model each AI job runs on, one row per job
 * with its choice, the presets Economy / Balanced / Quality, economy mode,
 * where to save and "Compare models" (28.9), then the price list. A saved
 * change reaches every server within 30 seconds (the settings' cache).
 * Before this, the second tab of AI and Grady (/admin/ai?tab=models redirects).
 */
export default async function AdminModelsPage({ searchParams }: Props) {
  const context = await requireAdmin();
  await logAdminAction(context, "view", "ai.models");
  const q = adminQuery(await searchParams, "models");
  return (
    <>
      <AdminPageHeader section="models" q={q} />
      <div className="flex flex-col gap-6">
        <div data-tutorial="admin-ai-models">
          <Suspense fallback={<CardSkeleton height={640} />}>
            <ModelsCard
              readOnly={!adminCan(context, "editGradyModels")}
              canCompare={adminCan(context, "compareModels")}
            />
          </Suspense>
        </div>
        <ModelPriceCard />
      </div>
    </>
  );
}

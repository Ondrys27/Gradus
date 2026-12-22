import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AllSpacesGate } from "@/features/account/all-spaces/picker";
import { AllSpacesHome } from "@/features/account/all-spaces/views";
import { HomeDashboard } from "@/features/workers/worker-env/home-dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("dashboard") };
}

export default function DashboardPage() {
  // "All companies" (36.6): every company at once.
  return (
    <AllSpacesGate all={<AllSpacesHome />}>
      <HomeDashboard />
    </AllSpacesGate>
  );
}

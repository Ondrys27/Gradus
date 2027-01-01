import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CompanyView } from "@/features/settings/company-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.groups.company");
  return { title: t("title") };
}

export default function Page() {
  return <CompanyView />;
}

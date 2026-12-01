import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InstallSettingsView } from "@/features/pwa/settings-view";
import { APP_NAME } from "@/lib/constants";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.groups.install");
  return { title: t("title", { appName: APP_NAME }) };
}

export default function Page() {
  return <InstallSettingsView />;
}

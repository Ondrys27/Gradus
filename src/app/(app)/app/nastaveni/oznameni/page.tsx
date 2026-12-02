import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { NotificationsView } from "@/features/settings/notifications-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.groups.notifications");
  return { title: t("title") };
}

export default function Page() {
  return <NotificationsView />;
}

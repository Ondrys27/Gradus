import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AllSpacesGate } from "@/features/account/all-spaces/picker";
import { AllSpacesTasksView } from "@/features/account/all-spaces/views";
import { TasksView } from "@/features/crm-tasks/tasks-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("tasks") };
}

export default function TasksPage() {
  // "All companies" (36.6): every company at once.
  return (
    <AllSpacesGate all={<AllSpacesTasksView />}>
      <TasksView />
    </AllSpacesGate>
  );
}

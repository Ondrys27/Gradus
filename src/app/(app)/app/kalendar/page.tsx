import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AllSpacesGate } from "@/features/account/all-spaces/picker";
import { AllSpacesCalendarView } from "@/features/account/all-spaces/views";
import { CalendarView } from "@/features/calendar/calendar-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("calendar") };
}

export default function CalendarPage() {
  // "All companies" (36.6): every company at once.
  return (
    <AllSpacesGate all={<AllSpacesCalendarView />}>
      <CalendarView />
    </AllSpacesGate>
  );
}

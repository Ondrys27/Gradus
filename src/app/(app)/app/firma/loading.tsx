import { getTranslations } from "next-intl/server";
import { RouteSkeleton, RowsSkeleton, SegmentedSkeleton } from "@/components/layout/route-skeleton";

export default async function Loading() {
  const [tNav, t] = await Promise.all([getTranslations("nav"), getTranslations("sections.workers")]);
  return (
    <RouteSkeleton title={tNav("workers")} description={t("description")} action>
      <SegmentedSkeleton />
      <RowsSkeleton count={4} row="h-14 rounded-xl" />
    </RouteSkeleton>
  );
}

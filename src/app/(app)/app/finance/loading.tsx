import { getTranslations } from "next-intl/server";
import { RouteSkeleton, SegmentedSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const t = await getTranslations("finance");
  return (
    <RouteSkeleton title={t("title")} description={t("description")}>
      <SegmentedSkeleton />
      <Skeleton className="h-96 rounded-card" />
    </RouteSkeleton>
  );
}

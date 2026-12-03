import { getTranslations } from "next-intl/server";
import { RouteSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const t = await getTranslations("nav");
  return (
    <RouteSkeleton title={t("myRewards")}>
      <Skeleton className="h-40 rounded-card" />
      <Skeleton className="h-64 rounded-card" />
    </RouteSkeleton>
  );
}

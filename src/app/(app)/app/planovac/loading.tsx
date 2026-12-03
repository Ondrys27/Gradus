import { getTranslations } from "next-intl/server";
import { RouteSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const [tNav, t] = await Promise.all([getTranslations("nav"), getTranslations("scheduler")]);
  return (
    <RouteSkeleton title={tNav("scheduler")} description={t("description")}>
      <Skeleton className="h-48 rounded-3xl" />
    </RouteSkeleton>
  );
}

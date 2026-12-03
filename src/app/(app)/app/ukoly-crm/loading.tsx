import { getTranslations } from "next-intl/server";
import { InputSkeleton, RouteSkeleton, RowsSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const t = await getTranslations("crmTasks");
  return (
    <RouteSkeleton title={t("title")} description={t("description")} action>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Skeleton className="h-12 w-80 max-w-full rounded-xl mouse:h-10" />
          <InputSkeleton className="max-w-xs" />
        </div>
      </div>
      <RowsSkeleton count={3} row="h-20" />
    </RouteSkeleton>
  );
}

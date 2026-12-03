import { getTranslations } from "next-intl/server";
import { ChipsSkeleton, InputSkeleton, RouteSkeleton, RowsSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const [tNav, t] = await Promise.all([getTranslations("nav"), getTranslations("coldCalling")]);
  return (
    <RouteSkeleton title={tNav("coldCalling")} description={t("description")}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <div className="flex min-w-0 flex-col gap-3">
          <ChipsSkeleton count={3} />
          <InputSkeleton />
          <div className="min-h-5" />
          <RowsSkeleton count={6} row="h-15 rounded-card" />
        </div>
        <Skeleton className="h-[34rem] rounded-card" />
      </div>
    </RouteSkeleton>
  );
}

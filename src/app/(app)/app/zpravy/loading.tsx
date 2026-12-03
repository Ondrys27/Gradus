import { getTranslations } from "next-intl/server";
import { RouteSkeleton, RowsSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/** Messages: conversations on the left, the open one on the right (the phone shows the list). */
export default async function Loading() {
  const t = await getTranslations("messages");
  return (
    <RouteSkeleton gap="gap-4">
      <h1 className="page-title md:sr-only">{t("title")}</h1>
      <div className="md:grid md:h-[calc(100dvh-12.5rem)] md:min-h-[28rem] md:grid-cols-[18rem_minmax(0,1fr)] md:overflow-hidden md:rounded-card md:border md:border-line md:bg-surface/50 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 md:border-r md:border-line md:p-4">
          <Skeleton className="hidden h-7 w-32 md:block" />
          <RowsSkeleton count={5} row="h-16 rounded-xl" />
        </div>
        <div className="hidden md:block" />
      </div>
    </RouteSkeleton>
  );
}

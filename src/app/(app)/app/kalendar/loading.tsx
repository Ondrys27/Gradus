import { getTranslations } from "next-intl/server";
import { RouteSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const [tNav, t] = await Promise.all([getTranslations("nav"), getTranslations("calendar")]);
  return (
    <RouteSkeleton title={tNav("calendar")} description={t("description")} action gap="gap-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Skeleton className="h-11 w-24 rounded-lg mouse:h-10" />
        <Skeleton className="h-11 w-20 rounded-lg mouse:h-10" />
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-11 w-full rounded-full md:ml-auto md:w-72 mouse:h-10" />
      </div>
      <Skeleton className="h-[36rem] rounded-card" />
    </RouteSkeleton>
  );
}

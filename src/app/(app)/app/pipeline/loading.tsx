import { getTranslations } from "next-intl/server";
import { RouteSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const [tNav, t] = await Promise.all([getTranslations("nav"), getTranslations("pipeline")]);
  return (
    <RouteSkeleton title={tNav("pipeline")} description={t("description")} action>
      <div className="grid grid-cols-3 gap-2 md:gap-3">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-24 rounded-card md:h-28" />
        ))}
      </div>
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-72 w-72 shrink-0 rounded-card" />
        ))}
      </div>
    </RouteSkeleton>
  );
}

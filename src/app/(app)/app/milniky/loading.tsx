import { getTranslations } from "next-intl/server";
import { ChipsSkeleton, RouteSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const [tNav, t] = await Promise.all([getTranslations("nav"), getTranslations("milestones")]);
  return (
    <RouteSkeleton title={tNav("milestones")} description={t("description")} action>
      <ChipsSkeleton count={3} />
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-36 rounded-card" />
        ))}
      </div>
    </RouteSkeleton>
  );
}

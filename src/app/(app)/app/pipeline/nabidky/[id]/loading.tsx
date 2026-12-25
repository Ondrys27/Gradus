import { getTranslations } from "next-intl/server";
import { RouteSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default async function Loading() {
  const t = await getTranslations("offers");
  return (
    <RouteSkeleton title={t("pageTitle")} action>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-40 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
        </div>
        <Skeleton className="hidden aspect-[595/842] rounded-card md:block" />
      </div>
    </RouteSkeleton>
  );
}

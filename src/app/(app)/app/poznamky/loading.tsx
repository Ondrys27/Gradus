import { getTranslations } from "next-intl/server";
import { ButtonSkeleton, InputSkeleton, RouteSkeleton, RowsSkeleton } from "@/components/layout/route-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";

/** Notes: the list on the left, the open note on the right (the phone shows the list). */
export default async function Loading() {
  const t = await getTranslations("notes");
  return (
    <RouteSkeleton>
      <PageHeader title={t("title")} actions={<ButtonSkeleton />} />
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[17rem_minmax(0,1fr)] md:gap-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-12">
        <div className="flex flex-col gap-3">
          <InputSkeleton />
          <RowsSkeleton count={5} row="h-14 rounded-xl" />
        </div>
        <div className="hidden min-w-0 max-w-3xl flex-col gap-3 md:flex">
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      </div>
    </RouteSkeleton>
  );
}

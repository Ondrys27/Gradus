import { getTranslations } from "next-intl/server";
import { ChipsSkeleton, InputSkeleton, RouteSkeleton, RowsSkeleton } from "@/components/layout/route-skeleton";

export default async function Loading() {
  const [tNav, t] = await Promise.all([getTranslations("nav"), getTranslations("contacts")]);
  return (
    <RouteSkeleton title={tNav("contacts")} description={t("description")} action>
      <div className="flex flex-col gap-3">
        <ChipsSkeleton count={4} />
        <InputSkeleton />
      </div>
      <RowsSkeleton count={5} row="h-16 rounded-card" />
    </RouteSkeleton>
  );
}

import { RowsSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/** A settings page while it loads, inside the settings menu: its title and a few cards. */
export default function Loading() {
  return (
    <div data-route-loading="" aria-busy="true" className="flex w-full max-w-[560px] flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <RowsSkeleton count={4} row="h-16 rounded-card" />
    </div>
  );
}

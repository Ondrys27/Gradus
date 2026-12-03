import { RouteSkeleton } from "@/components/layout/route-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/** The dashboard while it loads: greeting, the day in a sentence, the tabs and widgets. */
export default function Loading() {
  return (
    <RouteSkeleton>
      <header className="flex flex-col gap-2">
        <h1 className="page-title">
          <Skeleton inline className="h-[0.8em] w-72 max-w-full" />
        </h1>
        <div className="min-h-6 max-w-2xl">
          <Skeleton className="h-6 w-72 max-w-full" />
        </div>
      </header>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-11 w-40 rounded-xl mouse:h-10" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton key={index} className={index < 2 ? "col-span-2 h-56 rounded-card" : "h-40 rounded-card"} />
          ))}
        </div>
      </div>
    </RouteSkeleton>
  );
}

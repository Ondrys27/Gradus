import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * The skeleton of a section while its page is on the way (35.1): each
 * section's loading.tsx draws its own header with the real title and the
 * shapes of its content, in the same grid and heights as the section's own
 * "loading" state, so nothing moves when the page arrives. The router keeps
 * these with the menu's prefetch, so a click shows one at once. The title
 * writes itself word by word and the shapes take their turns (35.2); the page
 * that follows fades in over them where they stand.
 */
export function RouteSkeleton({
  title,
  description,
  action = false,
  gap = "gap-6",
  children,
}: {
  title?: string;
  description?: string;
  /** The page has a main button next to the title. */
  action?: boolean;
  gap?: "gap-4" | "gap-5" | "gap-6";
  children?: ReactNode;
}) {
  return (
    <div data-route-loading="" data-stagger="" aria-busy="true" className={cn("flex flex-col", gap)}>
      {title !== undefined && (
        <PageHeader
          title={title}
          description={description}
          actions={action ? <ButtonSkeleton /> : undefined}
          animateTitle
        />
      )}
      {children}
    </div>
  );
}

/** A default button (h-11, on a mouse h-10). */
export function ButtonSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("h-11 w-36 rounded-lg mouse:h-10", className)} />;
}

/** A row of filter chips or tabs. */
export function ChipsSkeleton({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className="h-11 w-24 rounded-full mouse:h-9" />
      ))}
    </div>
  );
}

/** A switch of a few options in one pill (Segmented). */
export function SegmentedSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("h-12 w-full max-w-md rounded-full mouse:h-11", className)} />;
}

/** A search field. */
export function InputSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("h-11 w-full rounded-lg mouse:h-10", className)} />;
}

/** A list of rows of one height. */
export function RowsSkeleton({
  count,
  row,
  className,
}: {
  count: number;
  /** The row's height and corners, as the section draws them. */
  row: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className={cn("w-full", row)} />
      ))}
    </div>
  );
}

/** A record's own page (a contact, a milestone, an invoice): back link, title, cards. */
export function DetailSkeleton() {
  return (
    <div data-route-loading="" aria-busy="true" className="flex flex-col gap-6">
      <Skeleton className="h-5 w-28" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-80 max-w-full" />
        <Skeleton className="h-5 w-56 max-w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Skeleton className="h-80 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
      </div>
    </div>
  );
}

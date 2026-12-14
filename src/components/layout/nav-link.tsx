"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import type { LinkProps as AppDirLinkProps } from "next/dist/client/app-dir/link";
import { usePathname, useRouter } from "next/navigation";
import { markNavigating, readPendingHref, shouldMarkPending } from "./nav-pending";
import { recordVisit, warmHref } from "./prefetch/prefetch-store";
import { sectionTransition } from "./view-transition";

/**
 * A menu link. On screen it fetches the section's skeleton (loading.tsx), so
 * a click shows it at once; hovering it (or touching it on a phone) fetches
 * the whole page in advance, and hovering, touching or tabbing to it reads
 * the section's data into the query cache (35.1, prefetch/), so by the click
 * both are usually there. The whole pages of every section are not fetched
 * up front: that would load every section's code with the app. The click
 * itself marks the item active at once (nav-pending.ts) and counts the visit
 * for the start-up read-ahead of the two most used sections. Where the
 * browser has the View Transitions API, a change of section runs inside one
 * (view-transition.ts, 35.2): the old page fades under the new skeleton.
 */
export function NavLink({
  href,
  onNavigate,
  onMouseEnter,
  onTouchStart,
  onFocus,
  ...props
}: ComponentProps<typeof Link> & { href: string }) {
  const pathname = usePathname();
  const router = useRouter();
  // next/link is the App Router's link at run time (Next aliases it), but its
  // published types are the Pages Router's, which lack this prop.
  const prefetchOnHover: Pick<AppDirLinkProps, "unstable_dynamicOnHover"> = { unstable_dynamicOnHover: true };
  return (
    <Link
      href={href}
      {...(prefetchOnHover as object)}
      onNavigate={(event) => {
        onNavigate?.(event);
        recordVisit(href);
        if (!shouldMarkPending(pathname, href)) return;
        markNavigating(pathname, href);
        // The same navigation, inside a view transition where there is one.
        if (sectionTransition(() => router.push(href), () => readPendingHref() === null)) {
          event.preventDefault();
        }
      }}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        warmHref(href);
      }}
      onTouchStart={(event) => {
        onTouchStart?.(event);
        warmHref(href);
      }}
      onFocus={(event) => {
        onFocus?.(event);
        warmHref(href);
      }}
      {...props}
    />
  );
}

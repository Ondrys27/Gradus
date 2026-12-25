"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HOME_PATH } from "@/lib/auth/routes";
import { allSpacesPage } from "@/features/account/all-spaces/logic";
import { AllSpacesPicker } from "@/features/account/all-spaces/picker";
import { useAllSpaces } from "@/features/account/all-spaces/queries";
import { NoAccess } from "@/features/workers/access-request/no-access";
import { NAV_GRANT_SECTION } from "@/features/workers/access-request/sections";
import { isActivePath, isPathAllowed, navItems, navItemsFor, workerOnlyItems } from "./nav-items";
import { useNavAccess, useNavItems } from "./use-nav";

/**
 * Keeps an account inside its own sidebar: an owner never lands on the worker
 * pages, and nobody lands on a section they have not unlocked yet by typing
 * its address (the sidebar already hides it; this is the safety net for a
 * direct visit). A worker on the address of a section the owner did not open
 * reads why and may ask for it (32.1) instead of being sent away. A section
 * whose lock state has not loaded yet is let through rather than bounced, so
 * page changes never wait on it.
 *
 * In "All companies" (36.6) the dashboard, Tasks and Calendar show every
 * company (each read with that company's rights), so the active space's
 * locks do not apply to them; every other section asks for a company first.
 */
export function SectionGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const access = useNavAccess();
  // Every section of the account: one hidden from the menu (30.9) still opens by address, locks still hold.
  const { all: items } = useNavItems();
  const permitted = isPathAllowed(pathname, access);
  const section = items.find((item) => isActivePath(pathname, item.href));
  const allowed = permitted && (!section || !section.locked);
  const askFor = !permitted && access ? askableSection(pathname, access) : null;
  const allSpaces = useAllSpaces();
  const allMode = allSpaces ? allSpacesPage(pathname) : "pass";
  const bounce = allMode === "pass" && !allowed && !askFor;

  useEffect(() => {
    if (bounce) router.replace(HOME_PATH);
  }, [bounce, router]);

  if (allMode === "all") return children;
  if (allMode === "pick") return <AllSpacesPicker />;
  if (askFor) return <NoAccess section={askFor} />;
  return allowed ? children : null;
}

/**
 * The section a worker may ask for on this page: one of the menu they do not
 * have. Pages under a section they do have (a person's page in Company) are
 * not a question of access, they go home.
 */
function askableSection(pathname: string, access: NonNullable<ReturnType<typeof useNavAccess>>) {
  const page = [...navItems, ...workerOnlyItems].find((item) => isActivePath(pathname, item.href));
  if (!page) return null;
  if (navItemsFor(access).some((item) => item.key === page.key)) return null;
  return NAV_GRANT_SECTION[page.key] ?? null;
}

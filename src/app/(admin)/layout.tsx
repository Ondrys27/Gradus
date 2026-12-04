import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppRoot, appRootMetadata } from "@/components/app-root";
import { MOTION_COOKIE, serverMotionLevel } from "@/lib/motion-level";

export { rootViewport as viewport } from "@/components/root-document";

/** The administration: rendered per request, never indexed, linked from nowhere. */
export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await appRootMetadata()),
    robots: { index: false, follow: false, nocache: true },
  };
}

export const dynamic = "force-dynamic";

export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  // A calm canvas: no grid and no glows behind numbers. The level of motion
  // from the cookie this device wrote in the app (35.2).
  const motion = serverMotionLevel((await cookies()).get(MOTION_COOKIE)?.value, null);
  return (
    <AppRoot backdrop="plain" motion={motion}>
      {children}
    </AppRoot>
  );
}

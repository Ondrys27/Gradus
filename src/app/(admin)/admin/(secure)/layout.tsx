import { Suspense } from "react";
import { cookies } from "next/headers";
import { AppStart } from "@/components/layout/app-start";
import { AdminMotionSync } from "@/components/layout/motion-sync";
import { AdminIdleGuard } from "@/features/admin/admin-session";
import { requireAdmin } from "@/features/admin/server/guard";
import {
  AdminBottomNav,
  AdminHotkeys,
  AdminPhoneBar,
  AdminSidebar,
} from "@/features/admin/ui/admin-nav";
import { AdminViewMain, AdminViewProvider } from "@/features/admin/ui/admin-view";
import { AdminAnchorHighlight } from "@/features/admin/ui/anchor-highlight";
import { AdminGuide } from "@/features/tutorial/guide/admin-guide";
import { MOTION_COOKIE, serverMotionLevel, shouldPlayStart, START_COOKIE } from "@/lib/motion-level";

/**
 * Everything inside needs the owner or an admin with the second factor and a
 * live admin session. A menu of five groups on the left (a bar along the
 * bottom on a phone); every page brings its own sticky bar with its name
 * and controls.
 */
export default async function AdminSecureLayout({ children }: { children: React.ReactNode }) {
  const [context, cookieStore] = await Promise.all([requireAdmin(), cookies()]);
  // The start with the mark (35.2) lands on the administration's own logo.
  const start = shouldPlayStart({
    started: cookieStore.get(START_COOKIE) !== undefined,
    level: serverMotionLevel(cookieStore.get(MOTION_COOKIE)?.value, null),
  });

  return (
    <AdminViewProvider>
      <div className="flex min-h-dvh bg-canvas">
        <Suspense>
          <AdminSidebar actor={{ role: context.role, level: context.level }} />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          <AdminPhoneBar />
          <AdminViewMain className="mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-4 pb-[calc(80px+env(safe-area-inset-bottom))] lg:px-6 lg:pb-10">
            {children}
          </AdminViewMain>
        </div>
        <Suspense>
          <AdminBottomNav actor={{ role: context.role, level: context.level }} />
          <AdminHotkeys actor={{ role: context.role, level: context.level }} />
          <AdminAnchorHighlight />
          <AdminGuide actor={{ role: context.role, level: context.level }} />
        </Suspense>
        <AdminIdleGuard expiresAt={context.expiresAt} />
        <AdminMotionSync />
        {start && <AppStart />}
      </div>
    </AdminViewProvider>
  );
}

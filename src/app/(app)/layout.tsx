import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppRoot, appRootMetadata } from "@/components/app-root";
import { AppShell } from "@/components/layout/app-shell";
import { AppStart } from "@/components/layout/app-start";
import { initialAppearance } from "@/features/appearance/server/initial-appearance";
import { loadAccount } from "@/features/account/load-account";
import { PaintedMotionProvider } from "@/features/appearance/motion-setting";
import { SessionProvider } from "@/features/account/session-provider";
import { getLocale } from "next-intl/server";
import { loginPath } from "@/lib/auth/routes";
import { MOTION_COOKIE, serverMotionLevel, shouldPlayStart, START_COOKIE } from "@/lib/motion-level";
import { APP_OMITTED_NAMESPACES } from "@/i18n/client-messages";

export { rootViewport as viewport } from "@/components/root-document";
export const generateMetadata = appRootMetadata;

/**
 * The one place the session is verified. Next.js keeps this layout mounted
 * across page changes, so it runs when the app starts, not on every click.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const account = await loadAccount();
  if (!account) redirect(loginPath(await getLocale()));
  // The block of the day (or the custom theme) already in the server HTML: no flash of the old theme.
  const [appearance, cookieStore] = await Promise.all([initialAppearance(account), cookies()]);
  // How much the page moves and whether the start plays (35.2): decided here,
  // so the first HTML already has the plate and the mark, no flash in between.
  const motion = serverMotionLevel(cookieStore.get(MOTION_COOKIE)?.value, account.settings);
  const start = shouldPlayStart({ started: cookieStore.get(START_COOKIE) !== undefined, level: motion });

  return (
    <AppRoot appearance={appearance} omitMessages={APP_OMITTED_NAMESPACES} motion={motion}>
      <SessionProvider initial={account}>
        <PaintedMotionProvider level={motion}>
          <AppShell>{children}</AppShell>
        </PaintedMotionProvider>
        {start && <AppStart />}
      </SessionProvider>
    </AppRoot>
  );
}

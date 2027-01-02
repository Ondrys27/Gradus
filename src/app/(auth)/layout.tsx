import { AppRoot, appRootMetadata } from "@/components/app-root";
import { WEB_FONT_VARIABLES } from "@/features/marketing/fonts";
import { SiteFooter } from "@/features/marketing/site-footer";
import { SiteHeader } from "@/features/marketing/site-header";
import { WEB_THEME } from "@/features/marketing/web";
import { isPublicSignupEnabled } from "@/lib/signup";

export { rootViewport as viewport } from "@/components/root-document";
export const generateMetadata = appRootMetadata;

/** The sign-in pages are part of the website: its header, footer, palette and headline face. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppRoot fixedTheme={WEB_THEME} backdrop="plain" className={WEB_FONT_VARIABLES}>
      <div className="flex min-h-dvh flex-col">
        <SiteHeader signupEnabled={isPublicSignupEnabled()} />
        <main className="flex flex-1 flex-col overflow-x-clip">{children}</main>
        <SiteFooter />
      </div>
    </AppRoot>
  );
}

import type { ReactNode } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getLocale, getMessages, getTimeZone, getTranslations } from "next-intl/server";
import { IntlProvider } from "@/components/intl-provider";
import { Providers } from "@/components/providers";
import { RootDocument } from "@/components/root-document";
import type { AppearanceView } from "@/features/appearance/custom-tokens";
import { pwaMetadata } from "@/features/pwa/metadata";
import { PwaRuntime } from "@/features/pwa/pwa-runtime";
import { withoutNamespaces } from "@/i18n/client-messages";
import { APP_NAME } from "@/lib/constants";
import type { MotionLevel } from "@/lib/motion-level";
import { DEFAULT_THEME, isThemeKey, THEME_COOKIE } from "@/lib/themes";

/** Title template and description of the app and the sign-in pages, and the installed app (32.5). */
export async function appRootMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations("meta"), getLocale()]);
  return {
    ...pwaMetadata(locale),
    title: { default: APP_NAME, template: t("titleTemplate", { appName: APP_NAME }) },
    description: t("description", { appName: APP_NAME }),
  };
}

/**
 * Root of the app, the sign-in pages and the design system: rendered per
 * request, language from the address or the account, theme from the cookie.
 */
export async function AppRoot({
  children,
  backdrop = "app",
  appearance,
  omitMessages,
  motion,
  fixedTheme,
  className,
}: {
  children: ReactNode;
  /** "app" draws the grid and the glows; "plain" is the bare canvas (the administration). */
  backdrop?: "app" | "plain";
  /**
   * The app resolves the theme on the server from the account (the block of
   * the schedule, a custom theme) so the first paint is right; elsewhere the
   * cookie with the theme shown last time.
   */
  appearance?: AppearanceView;
  /** Namespaces the browser never needs here (the app leaves out the administration's, 35.1). */
  omitMessages?: readonly string[];
  /** The level of motion of the first paint (35.2), from the account or its cookie. */
  motion?: MotionLevel;
  /** A palette of its own instead of the theme last shown (the sign-in pages look like the website). */
  fixedTheme?: string;
  className?: string;
}) {
  const [locale, messages, timeZone, cookieStore] = await Promise.all([
    getLocale(),
    getMessages(),
    getTimeZone(),
    cookies(),
  ]);
  // The theme shown last time; the app corrects it from user_settings once loaded.
  const storedTheme = cookieStore.get(THEME_COOKIE)?.value;
  const theme =
    fixedTheme ?? appearance?.theme ?? (isThemeKey(storedTheme) ? storedTheme : DEFAULT_THEME);

  return (
    <RootDocument
      lang={locale}
      theme={theme}
      appearance={appearance ? { style: appearance.style, attrs: appearance.attrs } : undefined}
      backdrop={backdrop}
      motion={motion}
      className={className}
    >
      <IntlProvider
        locale={locale}
        messages={omitMessages ? withoutNamespaces(messages, omitMessages) : messages}
        timeZone={timeZone}
      >
        <Providers>{children}</Providers>
        <PwaRuntime />
      </IntlProvider>
    </RootDocument>
  );
}

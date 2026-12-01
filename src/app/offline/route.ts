import { getTranslations } from "next-intl/server";
import { offlinePageHtml, type OfflineTexts } from "@/features/pwa/offline-page";
import { locales } from "@/i18n/locales";
import { APP_NAME } from "@/lib/constants";

export const dynamic = "force-static";

/** "You're offline" (32.5): the one page the service worker keeps, shown when a page cannot load. */
export async function GET() {
  const entries = await Promise.all(
    locales.map(async (locale): Promise<[string, OfflineTexts]> => {
      const t = await getTranslations({ locale, namespace: "pwa.offline" });
      return [locale, { title: t("title"), text: t("text", { appName: APP_NAME }), retry: t("retry") }];
    }),
  );
  return new Response(offlinePageHtml(Object.fromEntries(entries)), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex",
    },
  });
}

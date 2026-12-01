import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InstallGuide } from "@/features/pwa/install-guide";
import { APP_NAME } from "@/lib/constants";
import type { SiteLocale } from "@/lib/routes";
import { pageMetadata } from "./seo";

export async function installMetadata(locale: SiteLocale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "marketing.install" });
  return pageMetadata({
    page: "install",
    locale,
    title: t("title", { appName: APP_NAME }),
    description: t("description", { appName: APP_NAME }),
  });
}

/**
 * /aplikace (/en/install; 32.5): how to put Gradus on the home screen or in the
 * dock, for the device and browser the page is open in (picked in the
 * browser, so the page stays static), the other guides one tap away.
 */
export async function InstallPage({ locale }: { locale: SiteLocale }) {
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "marketing.install" });
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-16 md:py-24">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-bold tracking-tight text-balance text-ink md:text-5xl">
          {t("title", { appName: APP_NAME })}
        </h1>
        <p className="text-ink-soft">{t("intro", { appName: APP_NAME })}</p>
      </header>
      <InstallGuide from="web" />
    </article>
  );
}

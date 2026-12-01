import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { APP_GUIDE_SECTIONS } from "@/features/tutorial/ui-map/types";
import { APP_NAME } from "@/lib/constants";
import { LOCALIZED_PAGES, type SiteLocale } from "@/lib/routes";
import { absoluteUrl, pageMetadata, serializeJsonLd } from "../seo";
import { faqJsonLd, groupFaq } from "./faq";
import { loadPublishedFaq } from "./faq-data";
import { HelpSearch } from "./help-search";

export async function helpMetadata(locale: SiteLocale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "marketing.help" });
  return pageMetadata({
    page: "help",
    locale,
    title: t("title"),
    description: t("description", { appName: APP_NAME }),
  });
}

/**
 * /napoveda (/en/help; 32.3): what people ask Grady about the app, as an
 * administrator published it, by section with a search and schema.org
 * FAQPage for search engines. Nothing is published on its own.
 */
export async function HelpPage({ locale }: { locale: SiteLocale }) {
  setRequestLocale(locale);
  const [t, tGuides, items] = await Promise.all([
    getTranslations({ locale, namespace: "marketing.help" }),
    getTranslations({ locale, namespace: "tutorial.guides" }),
    loadPublishedFaq(locale),
  ]);
  const groups = groupFaq(items, APP_GUIDE_SECTIONS).map((group) => ({
    ...group,
    name:
      group.section !== "none" && tGuides.has(`${group.section}.name` as never)
        ? tGuides(`${group.section}.name` as never)
        : t("general"),
  }));
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-16 md:py-24">
      {items.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(faqJsonLd(items, absoluteUrl(LOCALIZED_PAGES.help[locale]))),
          }}
        />
      )}
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-bold tracking-tight text-balance text-ink md:text-5xl">{t("title")}</h1>
        <p className="text-ink-soft">{t("intro", { appName: APP_NAME })}</p>
      </header>
      <HelpSearch
        groups={groups}
        labels={{
          search: t("search"),
          placeholder: t("searchPlaceholder"),
          empty: t("empty"),
          noResults: t("noResults"),
          steps: t("steps"),
        }}
      />
    </article>
  );
}

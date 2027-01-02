import type { Metadata, MetadataRoute } from "next";
import type { CatalogPlan } from "@/config/pricing";
import { pageCurrency } from "@/features/currency/visitor-currency";
import { localizePlans } from "@/features/plan/localized";
import { monthlyPrice, perWorkerPrice, planText, sortedPlans } from "@/features/plan/catalog";
import { APP_NAME } from "@/lib/constants";
import { LOCALIZED_PAGES, SITE_LOCALES, type SiteLocale } from "@/lib/routes";

/** Public pages that belong in search results, in both languages. */
export const INDEXED_PAGES = ["home", "pricing", "help", "install", "terms", "privacy"] as const;
export type IndexedPage = (typeof INDEXED_PAGES)[number];

const OG_LOCALE: Record<SiteLocale, string> = { cs: "cs_CZ", en: "en_US" };

/** Absolute base of the public site; NEXT_PUBLIC_SITE_URL in production. */
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  return (configured || "http://localhost:3000").replace(/\/+$/, "");
}

export function absoluteUrl(path: string): string {
  return `${siteUrl()}${path === "/" ? "/" : path}`;
}

/** Canonical address plus hreflang alternates; Czech is the x-default. */
export function alternatesFor(page: IndexedPage, locale: SiteLocale): Metadata["alternates"] {
  const paths = LOCALIZED_PAGES[page];
  return {
    canonical: paths[locale],
    languages: { cs: paths.cs, en: paths.en, "x-default": paths.cs },
  };
}

/** Title, description, hreflang and Open Graph of one public page. */
export function pageMetadata({
  page,
  locale,
  title,
  description,
  absoluteTitle = false,
}: {
  page: IndexedPage;
  locale: SiteLocale;
  title: string;
  description: string;
  /** The home page's title stands alone, without the "· Gradus" template. */
  absoluteTitle?: boolean;
}): Metadata {
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: alternatesFor(page, locale),
    openGraph: {
      type: "website",
      siteName: APP_NAME,
      locale: OG_LOCALE[locale],
      alternateLocale: SITE_LOCALES.filter((other) => other !== locale).map((o) => OG_LOCALE[o]),
      url: LOCALIZED_PAGES[page][locale],
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Every indexed page in both languages, each with its hreflang alternates. */
export function sitemapEntries(lastModified: Date): MetadataRoute.Sitemap {
  return INDEXED_PAGES.flatMap((page) =>
    SITE_LOCALES.map((locale) => ({
      url: absoluteUrl(LOCALIZED_PAGES[page][locale]),
      lastModified,
      changeFrequency:
        page === "home" || page === "pricing" || page === "help" ? ("weekly" as const) : ("yearly" as const),
      priority:
        page === "home" ? 1 : page === "pricing" ? 0.8 : page === "help" || page === "install" ? 0.6 : 0.3,
      alternates: {
        languages: Object.fromEntries(
          SITE_LOCALES.map((other) => [other, absoluteUrl(LOCALIZED_PAGES[page][other])]),
        ),
      },
    })),
  );
}

/**
 * schema.org SoftwareApplication with one offer per plan of the published
 * catalog, in the page's language and currency, without VAT.
 */
export function softwareApplicationJsonLd({
  locale,
  description,
  plans,
  workerPrices = false,
}: {
  locale: SiteLocale;
  description: string;
  plans: readonly CatalogPlan[];
  /** WORKER_BILLING_VISIBLE (28.1): the price of a worker as a second offer part. */
  workerPrices?: boolean;
}) {
  // The page's own currency (CZK on the Czech site, EUR on the English one), only
  // with a manual price: a converted one moves with the rate. Else EUR.
  const { plans: priced, currency } = localizePlans(plans, pageCurrency(locale), {});
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: APP_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: locale,
    url: absoluteUrl(LOCALIZED_PAGES.home[locale]),
    description,
    offers: sortedPlans(priced).map((plan) => {
      const perWorker = workerPrices ? perWorkerPrice(plan, currency, "monthly") : null;
      const monthly = {
        "@type": "UnitPriceSpecification",
        price: monthlyPrice(plan, currency, "monthly"),
        priceCurrency: currency,
        billingDuration: "P1M",
        valueAddedTaxIncluded: false,
      };
      return {
        "@type": "Offer",
        name: planText(plan.name, locale),
        price: monthly.price,
        priceCurrency: currency,
        url: absoluteUrl(LOCALIZED_PAGES.pricing[locale]),
        priceSpecification:
          perWorker === null
            ? monthly
            : [
                monthly,
                {
                  "@type": "UnitPriceSpecification",
                  price: perWorker,
                  priceCurrency: currency,
                  billingDuration: "P1M",
                  referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitText: "worker" },
                  valueAddedTaxIncluded: false,
                },
              ],
      };
    }),
  };
}

/** schema.org FAQPage from the questions of "Než začneš." (the same texts as on the page). */
export function faqJsonLd(items: readonly { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

/** JSON for a `<script type="application/ld+json">`, safe against `</script>` in texts. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

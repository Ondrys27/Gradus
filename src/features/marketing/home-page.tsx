import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { loadWorkerBillingVisible } from "@/features/plan/worker-billing-server";
import { getPublishedPlans } from "@/features/plan/catalog-server";
import { APP_NAME } from "@/lib/constants";
import { homeAnchorId, type SiteLocale } from "@/lib/routes";
import { isPublicSignupEnabled } from "@/lib/signup";
import { Band } from "./home/band";
import { ClaudeSection } from "./home/claude";
import { Closing } from "./home/closing";
import { Faq } from "./home/faq";
import { FAQ_ITEMS } from "./home/faq-items";
import { Game } from "./home/game";
import { GradySection } from "./home/grady";
import { Hero } from "./home/hero";
import { Morning } from "./home/morning";
import { PricingSection } from "./home/pricing-section";
import { faqJsonLd, pageMetadata, serializeJsonLd, softwareApplicationJsonLd } from "./seo";

export async function homeMetadata(locale: SiteLocale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "marketing.meta" });
  return pageMetadata({
    page: "home",
    locale,
    title: t("homeTitle", { appName: APP_NAME }),
    description: t("homeDescription", { appName: APP_NAME }),
    absoluteTitle: true,
  });
}

/**
 * The home page (38.5, docs/navrhy/uvodni-stranka-2027-01.png): the promise
 * with the stairs, the dark band, the dashboard, Grady, the game, Claude,
 * the plans, the questions and the last call.
 */
export async function HomePage({ locale }: { locale: SiteLocale }) {
  setRequestLocale(locale);
  const [tMeta, tFaq, plans, workerPrices] = await Promise.all([
    getTranslations({ locale, namespace: "marketing.meta" }),
    getTranslations({ locale, namespace: "marketing.home.faq" }),
    getPublishedPlans(),
    loadWorkerBillingVisible().catch(() => false),
  ]);
  const signupEnabled = isPublicSignupEnabled();
  const jsonLd = [
    softwareApplicationJsonLd({
      locale,
      description: tMeta("homeDescription", { appName: APP_NAME }),
      plans,
      workerPrices,
    }),
    faqJsonLd(
      FAQ_ITEMS.map((item) => ({
        question: tFaq(`items.${item}.question`, { appName: APP_NAME }),
        answer: tFaq.markup(`items.${item}.answer`, {
          appName: APP_NAME,
          pricing: (chunks) => chunks,
        }),
      })),
    ),
  ];

  return (
    <>
      {jsonLd.map((data, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
        />
      ))}
      <Hero locale={locale} signupEnabled={signupEnabled} />
      <Band locale={locale} />
      <Morning locale={locale} id={homeAnchorId(locale, "features")} />
      <GradySection locale={locale} />
      <Game locale={locale} id={homeAnchorId(locale, "game")} />
      <ClaudeSection locale={locale} />
      <PricingSection locale={locale} signupEnabled={signupEnabled} />
      <Faq />
      <Closing locale={locale} signupEnabled={signupEnabled} />
    </>
  );
}

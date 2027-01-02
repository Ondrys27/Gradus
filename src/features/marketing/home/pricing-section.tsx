import { getTranslations } from "next-intl/server";
import { getExchangeRates } from "@/features/currency/server/rates";
import { getPublishedPlans } from "@/features/plan/catalog-server";
import { loadWorkerBillingVisible } from "@/features/plan/worker-billing-server";
import { homeAnchorId, type SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { WebPricing } from "../web-pricing";
import { HEADLINE, WRAP } from "../web";
import { PricingRows } from "./pricing-rows";

/**
 * 7. "14 dní zdarma. Pak si vybereš." — the published plans as rows on the
 * home page (`variant="rows"`), and as the cards of the /cenik page
 * (`variant="cards"`), both from the same catalog and the same rates.
 */
export async function PricingSection({
  locale,
  signupEnabled,
  variant = "rows",
}: {
  locale: SiteLocale;
  signupEnabled: boolean;
  variant?: "rows" | "cards";
}) {
  const [t, tPage, plans, rates, workerPrices] = await Promise.all([
    getTranslations({ locale, namespace: "marketing.home.pricing" }),
    getTranslations({ locale, namespace: "marketing.pricing" }),
    getPublishedPlans(),
    getExchangeRates(),
    loadWorkerBillingVisible().catch(() => false),
  ]);

  if (variant === "cards") {
    return (
      <section
        id={homeAnchorId(locale, "pricing")}
        aria-labelledby="pricing-title"
        className={cn(WRAP, "scroll-mt-6 pt-16 sm:pt-24")}
      >
        <header className="grid gap-5 lg:grid-cols-12 lg:items-end">
          <h1 id="pricing-title" className={cn(HEADLINE, "lg:col-span-6")}>
            {tPage("title")}
          </h1>
          <p className="max-w-[34rem] text-lg leading-relaxed text-ink-soft lg:col-span-6">
            {tPage("subtitle")}
          </p>
        </header>
        <div className="mt-12 md:mt-16">
          <WebPricing
            plans={plans}
            rates={rates}
            signupEnabled={signupEnabled}
            showWorkerPrices={workerPrices}
            faqHref={`#${homeAnchorId(locale, "faq")}`}
          />
        </div>
      </section>
    );
  }

  return (
    <section
      id={homeAnchorId(locale, "pricing")}
      data-theme="web-dark"
      aria-labelledby="pricing-title"
      className="scroll-mt-6 bg-canvas text-ink"
    >
      <div className={cn(WRAP, "py-20 sm:py-24 lg:py-32")}>
        <h2 id="pricing-title" className={cn(HEADLINE, "max-w-[12ch]")}>
          {t("title")}
        </h2>
        <div className="mt-10 sm:mt-14">
          <PricingRows plans={plans} rates={rates} signupEnabled={signupEnabled} />
        </div>
      </div>
    </section>
  );
}

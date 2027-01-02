"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { CatalogPlan } from "@/config/pricing";
import { registerHref } from "@/features/auth/signup-plan";
import { RateNote } from "@/features/currency/rate-note";
import { monthlyPrice, planText, sortedPlans } from "@/features/plan/catalog";
import { localizePlans } from "@/features/plan/localized";
import { BASE_CURRENCY } from "@/lib/currency";
import type { RateTable } from "@/lib/exchange-rates";
import { formatPrice } from "@/lib/format";
import { localizedPath, toSiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { useVisitorCurrency } from "../visitor-currency-hook";
import { webFormatSettings } from "../web-pricing";
import { DISPLAY } from "../web";

/**
 * The published plans as three rows: name, what it is for, the monthly price
 * in the visitor's currency (converted at the day's rate when there is no
 * price in it, and saying so). With public sign-up a row leads to the
 * registration with its plan picked; the full price list is one link away.
 */
export function PricingRows({
  plans,
  rates,
  signupEnabled,
}: {
  plans: readonly CatalogPlan[];
  rates: RateTable;
  signupEnabled: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("marketing.home.pricing");
  const tPlans = useTranslations("plans");
  const [currency] = useVisitorCurrency(locale);
  const prices = useMemo(() => localizePlans(plans, currency, rates), [plans, currency, rates]);
  const format = webFormatSettings(locale);
  const rowClass =
    "grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 border-t border-line-strong/70 py-6 sm:py-7 lg:grid-cols-[14rem_1fr_auto] lg:gap-x-10";

  return (
    <div className="flex flex-col gap-8" data-testid="home-pricing" data-currency={prices.currency}>
      <ul className="flex flex-col border-b border-line-strong/70">
        {sortedPlans(prices.plans).map((plan) => {
          const name = planText(plan.name, locale);
          const price = t("perMonth", {
            price: formatPrice(monthlyPrice(plan, prices.currency, "monthly"), prices.currency, format),
          });
          const content = (
            <>
              <span className={cn(DISPLAY, "text-[2rem] leading-none sm:text-[2.5rem]")}>{name}</span>
              <span className="col-span-2 text-base text-ink-muted sm:text-lg lg:col-span-1 lg:self-center">
                {planText(plan.tagline, locale)}
              </span>
              <span
                className={cn(
                  DISPLAY,
                  "col-start-2 row-start-1 text-xl font-bold tracking-[-0.02em] whitespace-nowrap tabular-nums sm:text-[1.75rem] lg:col-start-3",
                )}
              >
                {price}
              </span>
            </>
          );
          return (
            <li key={plan.key}>
              {signupEnabled ? (
                <Link
                  href={registerHref(locale, { planKey: plan.key, billing: "monthly" })}
                  data-plan={plan.key}
                  className={cn(
                    rowClass,
                    "outline-none transition-colors duration-(--motion-fast) hover:text-violet focus-visible:ring-4 focus-visible:ring-violet/40 [&:hover_span:first-child]:text-violet",
                  )}
                >
                  {content}
                  {/* What the row does, for a screen reader; the name keeps the visible text. */}
                  <span className="sr-only">{t("choose", { plan: name })}</span>
                </Link>
              ) : (
                <div className={rowClass}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-2 text-base text-ink-soft">
        <p>
          {t("note")}{" "}
          <Link
            href={localizedPath("pricing", toSiteLocale(locale))}
            className="font-semibold text-ink underline decoration-2 underline-offset-4 outline-none hover:text-violet focus-visible:ring-4 focus-visible:ring-violet/40"
          >
            {t("allPlans")}
          </Link>
        </p>
        {prices.derived && prices.rateAt && (
          <RateNote at={prices.rateAt} charged={BASE_CURRENCY} format={format} />
        )}
        {prices.currency !== prices.wanted && (
          <p className="text-sm text-ink-muted">{tPlans("vatNote")}</p>
        )}
      </div>
    </div>
  );
}

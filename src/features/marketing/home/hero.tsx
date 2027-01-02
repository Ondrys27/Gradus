import { getTranslations } from "next-intl/server";
import { APP_NAME } from "@/lib/constants";
import type { SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { SignupCta } from "../signup-cta";
import { HERO_HEADLINE, WRAP } from "../web";

/** The four steps as stairs; heights at 1440 px, scaled down on smaller screens. */
const STAIRS = [
  { key: "plan", height: 132 },
  { key: "contacts", height: 232 },
  { key: "deals", height: 332 },
  { key: "money", height: 432 },
] as const;

/** The violet step. */
const ACCENT_STEP = 2;

/**
 * 1. "Víš, co dál." with the promise in one sentence and the button; on the
 * right four columns rise like stairs, one after another, straight out of the
 * dark band under them. The words and the button never wait for the stairs.
 */
export async function Hero({
  locale,
  signupEnabled,
}: {
  locale: SiteLocale;
  signupEnabled: boolean;
}) {
  const [t, tCta] = await Promise.all([
    getTranslations({ locale, namespace: "marketing.home.hero" }),
    getTranslations({ locale, namespace: "marketing.cta" }),
  ]);

  return (
    <section aria-labelledby="hero-title" className="overflow-x-clip">
      <div className={cn(WRAP, "grid gap-12 pt-4 sm:pt-8 lg:grid-cols-12 lg:gap-6 lg:pt-10")}>
        <div className="flex flex-col items-start pb-2 lg:col-span-6 lg:pb-14">
          {/* The title breaks where the design breaks it: "Víš, / co dál." */}
          <h1 id="hero-title" className={HERO_HEADLINE}>
            {t("title")
              .split("\n")
              .map((line, index) => (
                <span key={index} className="block">
                  {line}
                </span>
              ))}
          </h1>
          <p className="mt-7 max-w-[31rem] text-lg leading-[1.45] text-ink sm:mt-9 sm:text-[1.375rem]">
            {t("lead", { appName: APP_NAME })}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-4 sm:mt-10">
            <SignupCta signupEnabled={signupEnabled} source="hero" long look="violet" />
            <p className="font-semibold text-ink">
              {signupEnabled ? t("noCard") : tCta("waitlistNote", { appName: APP_NAME })}
            </p>
          </div>
        </div>

        <ol
          aria-label={t("stairsLabel")}
          className="grid grid-cols-4 items-end gap-1.5 self-end [--stair-scale:0.5] sm:gap-2 sm:[--stair-scale:0.75] lg:col-span-6 lg:[--stair-scale:1]"
        >
          {STAIRS.map((stair, index) => (
            <li
              key={stair.key}
              className="overflow-hidden"
              style={{ height: `calc(${stair.height}px * var(--stair-scale))` }}
            >
              <div
                className={cn(
                  "web-stair flex h-full flex-col gap-0.5 rounded-t-xl px-2.5 pt-3 sm:rounded-t-2xl sm:px-4 sm:pt-5",
                  index === ACCENT_STEP ? "bg-violet text-on-violet" : "bg-ink text-canvas",
                )}
                style={{ "--i": index } as React.CSSProperties}
              >
                <span className="text-[0.6875rem] font-semibold sm:text-sm">
                  0{index + 1}
                </span>
                {/* On a phone the four columns are ~83 px wide, so the word follows the width (≈ 13 px at 390) until `sm:`. */}
                <span className="font-display text-[clamp(0.6875rem,3.4vw,0.875rem)] leading-tight font-bold tracking-[-0.02em] sm:text-xl lg:text-2xl">
                  {t(`stairs.${stair.key}`)}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

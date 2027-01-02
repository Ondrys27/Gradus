import { getTranslations } from "next-intl/server";
import { APP_NAME } from "@/lib/constants";
import type { SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { SignupCta } from "../signup-cta";
import { HEADLINE, HERO_HEADLINE, WRAP } from "../web";

/** 9. "Začni dnes." on the violet band, with the last button. */
export async function Closing({
  locale,
  signupEnabled,
}: {
  locale: SiteLocale;
  signupEnabled: boolean;
}) {
  const t = await getTranslations({ locale, namespace: "marketing.home.closing" });
  return (
    <section data-theme="web-dark" aria-labelledby="closing-title" className="bg-violet">
      <div className={cn(WRAP, "flex flex-col items-start gap-10 py-20 sm:py-24 lg:py-28")}>
        {/* The waitlist title is a sentence: it takes the size of a section headline. */}
        <h2 id="closing-title" className={cn(signupEnabled ? HERO_HEADLINE : HEADLINE, "text-white")}>
          {signupEnabled ? t("title") : t("titleWaitlist", { appName: APP_NAME })}
        </h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <SignupCta signupEnabled={signupEnabled} source="final" long look="ink" />
          <p className="text-base font-semibold text-white sm:text-lg">
            {signupEnabled ? t("note") : t("noteWaitlist", { appName: APP_NAME })}
          </p>
        </div>
      </div>
    </section>
  );
}

import { getTranslations } from "next-intl/server";
import { APP_NAME } from "@/lib/constants";
import type { SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { HEADLINE, WRAP } from "../web";
import { Reveal } from "./reveal";
import { Screenshot } from "./screenshot";

/**
 * 3. "Ráno otevřeš a vidíš, co hoří." and the dashboard of the app itself,
 * the one picture on the page. It rises gently when it comes on screen.
 */
export async function Morning({ locale, id }: { locale: SiteLocale; id: string }) {
  const t = await getTranslations({ locale, namespace: "marketing.home.morning" });
  return (
    <section id={id} aria-labelledby="morning-title" className="scroll-mt-6">
      <div className={cn(WRAP, "pt-20 pb-24 sm:pt-28 lg:pt-32 lg:pb-32")}>
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center lg:gap-8">
          <h2 id="morning-title" className={cn(HEADLINE, "max-w-[12ch] lg:col-span-8")}>
            {t("title")}
          </h2>
          <p className="max-w-[28rem] text-lg leading-[1.45] text-ink sm:text-xl lg:col-span-4 lg:col-start-9 lg:justify-self-end">
            {t("text")}
          </p>
        </div>
        <Reveal className="mt-12 sm:mt-16" style={{ "--web-rise": "40px" } as React.CSSProperties}>
          <Screenshot
            name="dashboard"
            mobileName="dashboard-mobile"
            alt={t("alt", { appName: APP_NAME })}
            sizes="(min-width: 1440px) 1296px, 90vw"
          />
        </Reveal>
      </div>
    </section>
  );
}

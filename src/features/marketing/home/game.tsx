import { getTranslations } from "next-intl/server";
import { APP_NAME } from "@/lib/constants";
import type { SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { HEADLINE, LEAD, WRAP } from "../web";
import { MilestoneDemo } from "./game-demo";

/** 5. "Rozjezd jako hra." with the milestone card the visitor finishes. */
export async function Game({ locale, id }: { locale: SiteLocale; id: string }) {
  const t = await getTranslations({ locale, namespace: "marketing.home.game" });
  return (
    <section id={id} aria-labelledby="game-title" className="scroll-mt-6">
      <div className={cn(WRAP, "grid gap-12 py-20 sm:py-24 lg:grid-cols-12 lg:items-center lg:gap-10 lg:py-32")}>
        <div className="flex flex-col gap-7 lg:col-span-6">
          <h2 id="game-title" className={cn(HEADLINE, "max-w-[10ch]")}>
            {t("title")}
          </h2>
          <p className="max-w-[33rem] text-lg leading-[1.45] text-ink sm:text-xl">{t("text")}</p>
          <p className={cn(LEAD, "max-w-[33rem] text-base text-ink-muted sm:text-lg")}>
            {t("toolMode", { appName: APP_NAME })}
          </p>
        </div>
        <MilestoneDemo className="lg:col-span-5 lg:col-start-8" />
      </div>
    </section>
  );
}

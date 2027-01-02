import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { HEADLINE, WRAP } from "../web";
import { GradyChat } from "./grady-chat";

/** 4. The dark band of Grady: the words on the left, the conversation on the right. */
export async function GradySection({ locale }: { locale: SiteLocale }) {
  const t = await getTranslations({ locale, namespace: "marketing.home.grady" });
  return (
    <section data-theme="web-dark" aria-labelledby="grady-title" className="bg-canvas text-ink">
      <div className={cn(WRAP, "grid gap-12 py-20 sm:py-24 lg:grid-cols-12 lg:items-center lg:gap-10 lg:py-32")}>
        <div className="flex flex-col gap-7 lg:col-span-5">
          <h2 id="grady-title" className={cn(HEADLINE, "max-w-[11ch]")}>
            {t("title")}
          </h2>
          <p className="max-w-[33rem] text-lg leading-[1.45] text-ink-soft sm:text-xl">{t("text")}</p>
        </div>
        <GradyChat className="lg:col-span-6 lg:col-start-7" />
      </div>
    </section>
  );
}

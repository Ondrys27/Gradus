import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { DISPLAY, WRAP } from "../web";

/** 2. The dark band the stairs stand on: "Nic ti neuteče." and one sentence. */
export async function Band({ locale }: { locale: SiteLocale }) {
  const t = await getTranslations({ locale, namespace: "marketing.home.band" });
  return (
    <section data-theme="web-dark" aria-labelledby="band-title" className="bg-canvas text-ink">
      <div className={cn(WRAP, "grid gap-4 py-10 lg:grid-cols-12 lg:items-center lg:gap-6 lg:py-12")}>
        <h2
          id="band-title"
          className={cn(DISPLAY, "text-[2rem] leading-none sm:text-[2.75rem] lg:col-span-5")}
        >
          {t("title")}
        </h2>
        <p className="max-w-[44rem] text-lg leading-relaxed text-ink-soft lg:col-span-7 lg:col-start-6">
          {t("text")}
        </p>
      </div>
    </section>
  );
}

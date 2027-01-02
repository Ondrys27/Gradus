import { ArrowRightIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { APP_NAME } from "@/lib/constants";
import { SETTINGS_PATH } from "@/features/settings/groups";
import type { SiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { DISPLAY, HEADLINE, WRAP } from "../web";
import { Reveal } from "./reveal";

const EXAMPLES = ["1", "2", "3"] as const;

/** Where the app explains how to connect Claude and the others (38.2). */
const CONNECT_GUIDE_PATH = `${SETTINGS_PATH}/integrace`;

/**
 * 6. "Nebo mu to prostě řekni." — three sentences a person says to Claude
 * with Gradus connected; they come in one after another.
 */
export async function ClaudeSection({ locale }: { locale: SiteLocale }) {
  const t = await getTranslations({ locale, namespace: "marketing.home.claude" });
  return (
    <section aria-labelledby="claude-title">
      <div className={cn(WRAP, "pt-6 pb-24 sm:pb-32 lg:pb-40")}>
        <h2 id="claude-title" className={cn(HEADLINE, "max-w-[11ch]")}>
          {t("title")}
        </h2>
        <p className="mt-7 max-w-[38rem] text-lg leading-[1.45] text-ink sm:text-xl">
          {t("text", { appName: APP_NAME })}
        </p>
        <Reveal as="ul" className="mt-10 flex flex-col sm:mt-12">
          {EXAMPLES.map((key, index) => (
            <li
              key={key}
              data-web-step
              style={{ "--reveal-i": index } as React.CSSProperties}
              className={cn(
                DISPLAY,
                "border-t-2 border-ink py-5 text-[1.5rem] leading-[1.15] font-semibold tracking-[-0.02em] sm:py-6 sm:text-[2rem] lg:text-[2.375rem]",
                index === EXAMPLES.length - 1 && "border-b-2",
              )}
            >
              {t(`examples.${key}`)}
            </li>
          ))}
        </Reveal>
        <a
          href={CONNECT_GUIDE_PATH}
          className="mt-6 inline-flex min-h-11 items-center gap-2 text-base font-semibold text-ink underline decoration-2 underline-offset-4 outline-none hover:text-violet focus-visible:ring-4 focus-visible:ring-violet/40"
        >
          {t("guide", { appName: APP_NAME })}
          <ArrowRightIcon aria-hidden className="size-4" />
        </a>
      </div>
    </section>
  );
}

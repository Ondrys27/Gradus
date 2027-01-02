"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { APP_NAME } from "@/lib/constants";
import { homeAnchorId, localizedPath, toSiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { HEADLINE, WRAP } from "../web";
import { FAQ_ITEMS, type FaqItem } from "./faq-items";

/**
 * 8. The questions people ask before they start, as a list with ink rules;
 * the first one open. Every answer is in the page whether open or not
 * (search engines, find in page); the FAQ schema comes from the same texts
 * (faqJsonLd in seo.ts).
 */
export function FaqList({
  className,
  questionTag: Question = "h3",
  defaultOpen = FAQ_ITEMS[0],
}: {
  className?: string;
  /** One level under the heading the caller puts above the list. */
  questionTag?: "h3" | "h4";
  defaultOpen?: FaqItem | null;
}) {
  const t = useTranslations("marketing.home.faq");
  const locale = toSiteLocale(useLocale());
  const [open, setOpen] = useState<FaqItem | null>(defaultOpen);
  const baseId = useId();

  return (
    <ul className={cn("flex flex-col border-b-2 border-ink", className)}>
      {FAQ_ITEMS.map((item) => {
        const isOpen = open === item;
        const panelId = `${baseId}-${item}`;
        return (
          <li key={item} className="border-t-2 border-ink">
            <Question className="m-0">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? null : item)}
                className="flex min-h-16 w-full cursor-pointer items-center gap-4 py-4 text-left text-lg font-bold text-ink outline-none focus-visible:ring-4 focus-visible:ring-violet/40 sm:text-xl"
              >
                <span className="flex-1">{t(`items.${item}.question`, { appName: APP_NAME })}</span>
                <PlusIcon
                  aria-hidden
                  strokeWidth={2.75}
                  className={cn(
                    "size-6 shrink-0 transition-transform duration-(--motion-base) ease-(--ease-standard) motion-reduce:transition-none",
                    isOpen && "rotate-45",
                  )}
                />
              </button>
            </Question>
            <div id={panelId} hidden={!isOpen}>
              <p className="max-w-[38rem] pb-6 text-base leading-relaxed text-ink-soft sm:text-lg">
                {t.rich(`items.${item}.answer`, {
                  appName: APP_NAME,
                  pricing: (chunks) => (
                    <Link
                      href={localizedPath("pricing", locale)}
                      className="font-semibold text-ink underline decoration-2 underline-offset-4 outline-none hover:text-violet focus-visible:ring-4 focus-visible:ring-violet/40"
                    >
                      {chunks}
                    </Link>
                  ),
                })}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The questions as their own section: "Než začneš." on the home page and under the /cenik plans. */
export function Faq({ questionTag = "h3" }: { questionTag?: "h3" | "h4" }) {
  const t = useTranslations("marketing.home.faq");
  const locale = toSiteLocale(useLocale());
  return (
    <section id={homeAnchorId(locale, "faq")} aria-labelledby="faq-title" className="scroll-mt-6">
      <div className={cn(WRAP, "grid gap-10 py-20 sm:py-24 lg:grid-cols-12 lg:gap-8 lg:py-32")}>
        <h2 id="faq-title" className={cn(HEADLINE, "lg:col-span-5")}>
          {t("title")}
        </h2>
        <FaqList questionTag={questionTag} className="lg:col-span-7 lg:col-start-6" />
      </div>
    </section>
  );
}

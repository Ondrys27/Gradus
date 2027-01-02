import { Suspense } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Logo } from "@/components/layout/logo";
import { GuestLocaleSwitcher } from "@/features/auth/guest-locale-switcher";
import { APP_NAME } from "@/lib/constants";
import { localizedPath, toSiteLocale } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { contactEmail } from "./contact";
import { WRAP } from "./web";

const linkClass =
  "flex min-h-11 min-w-11 items-center text-base text-ink underline decoration-1 underline-offset-4 outline-none hover:text-violet focus-visible:ring-4 focus-visible:ring-violet/40 mouse:min-h-8";

/** The dark footer: the name with one sentence, the links underlined, the language. */
export async function SiteFooter() {
  const [t, tNav, rawLocale] = await Promise.all([
    getTranslations("marketing.footer"),
    getTranslations("marketing.nav"),
    getLocale(),
  ]);
  const locale = toSiteLocale(rawLocale);
  const email = contactEmail();
  const links = [
    { href: localizedPath("pricing", locale), label: tNav("pricing") },
    { href: localizedPath("help", locale), label: t("help") },
    { href: localizedPath("install", locale), label: t("install") },
    { href: localizedPath("support", locale), label: t("support") },
    { href: localizedPath("terms", locale), label: t("terms") },
    { href: localizedPath("privacy", locale), label: t("privacy") },
  ];

  return (
    <footer
      data-theme="web-dark"
      aria-label={t("label")}
      className="bg-canvas pb-[calc(24px+env(safe-area-inset-bottom))] text-ink"
    >
      <div className={cn(WRAP, "flex flex-col gap-10 pt-14 md:flex-row md:items-start md:justify-between")}>
        <div className="flex flex-col gap-4">
          <Link
            href={localizedPath("home", locale)}
            className="flex min-h-11 items-center self-start rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-violet/40"
          >
            <Logo withName className="h-7" />
          </Link>
          <p className="max-w-[22rem] text-base leading-relaxed text-ink-soft sm:text-lg">
            {t("tagline", { appName: APP_NAME })}
          </p>
        </div>
        <div className="flex flex-col gap-6 md:items-end">
          <nav aria-label={t("navLabel")} className="flex flex-wrap gap-x-7 gap-y-1 md:justify-end">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className={linkClass}>
                {link.label}
              </Link>
            ))}
            {email && (
              <a href={`mailto:${email}`} className={linkClass}>
                {t("contact")}
              </a>
            )}
          </nav>
          <Suspense>
            <GuestLocaleSwitcher short className="self-start md:self-end" />
          </Suspense>
        </div>
      </div>
      <p className={cn(WRAP, "mt-10 text-sm text-ink-muted")}>
        {t("copyright", { year: String(new Date().getFullYear()), appName: APP_NAME })}
      </p>
    </footer>
  );
}

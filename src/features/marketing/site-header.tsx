"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { MenuIcon, XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Logo } from "@/components/layout/logo";
import { GuestLocaleSwitcher } from "@/features/auth/guest-locale-switcher";
import { useCloseOnErrorScreen } from "@/features/errors/error-screen-state";
import { APP_NAME } from "@/lib/constants";
import { TRANSITION } from "@/lib/motion";
import { homeAnchor, localizedPath, toSiteLocale } from "@/lib/routes";
import { lockPageScroll } from "@/lib/scroll-lock";
import { cn } from "@/lib/utils";
import { SignupCta } from "./signup-cta";
import { WRAP } from "./web";

const linkClass =
  "flex min-h-11 items-center rounded-lg px-2.5 text-base font-medium text-ink outline-none transition-colors hover:text-violet focus-visible:ring-4 focus-visible:ring-violet/40";

/**
 * The website's header as drawn: the logo, the three anchors and "Sign in"
 * underlined, on the paper itself (it scrolls with the page). Phones get a
 * full-screen menu with the main button and the language.
 */
export function SiteHeader({ signupEnabled }: { signupEnabled: boolean }) {
  const t = useTranslations("marketing.nav");
  const locale = toSiteLocale(useLocale());
  const [menuOpen, setMenuOpen] = useState(false);
  // An error page closes the menu (and its scroll lock).
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useCloseOnErrorScreen(closeMenu);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    const release = lockPageScroll();
    window.addEventListener("keydown", close);
    return () => {
      release();
      window.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  const links = [
    { href: homeAnchor(locale, "features"), label: t("features") },
    { href: homeAnchor(locale, "game"), label: t("game") },
    { href: homeAnchor(locale, "pricing"), label: t("pricing") },
  ];
  const login = localizedPath("login", locale);

  return (
    <header className={cn(menuOpen && "fixed inset-0 z-nav flex flex-col bg-canvas")}>
      <div className={cn(WRAP, "flex h-20 items-center gap-2 sm:h-24")}>
        <Link
          href={localizedPath("home", locale)}
          aria-label={t("home", { appName: APP_NAME })}
          className="flex min-h-11 items-center rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-violet/40"
        >
          <Logo withName className="h-8" />
        </Link>

        <nav aria-label={t("label")} className="ml-auto hidden items-center gap-1 lg:flex">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={linkClass}>
              {link.label}
            </Link>
          ))}
          <Link
            href={login}
            className={cn(linkClass, "font-semibold underline decoration-2 underline-offset-[6px]")}
          >
            {t("login")}
          </Link>
        </nav>

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          aria-label={menuOpen ? t("closeMenu") : t("menu")}
          onClick={() => setMenuOpen((open) => !open)}
          className="ml-auto grid size-11 cursor-pointer place-items-center rounded-xl text-ink outline-none focus-visible:ring-4 focus-visible:ring-violet/40 lg:hidden"
        >
          {menuOpen ? (
            <XIcon aria-hidden className="size-7" />
          ) : (
            <MenuIcon aria-hidden className="size-7" />
          )}
        </button>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            id="site-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={TRANSITION.enter}
            className={cn(
              WRAP,
              "flex flex-1 flex-col gap-8 overflow-y-auto pt-4 pb-[calc(24px+env(safe-area-inset-bottom))] lg:hidden",
            )}
          >
            <nav aria-label={t("label")}>
              <ul className="flex flex-col">
                {[...links, { href: login, label: t("login") }].map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-16 items-center border-b-2 border-ink font-display text-3xl font-bold tracking-[-0.02em] text-ink outline-none focus-visible:ring-4 focus-visible:ring-violet/40"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-auto flex flex-col gap-6">
              <SignupCta signupEnabled={signupEnabled} source="menu" long look="violet" className="w-full" />
              <Suspense>
                <GuestLocaleSwitcher short className="self-center" />
              </Suspense>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

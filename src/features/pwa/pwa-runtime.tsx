"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { whenIdle } from "@/lib/idle";
import { externalHref, isStandalone } from "./display";
import { startInstallCapture } from "./install-prompt";
import { LOCALE_STORAGE_KEY } from "./offline-page";
import { SERVICE_WORKER_PATH } from "./service-worker";

/**
 * The installed app's side of every page of the app, the sign-in pages and
 * the website (32.5): registers the service worker (once the page is idle),
 * keeps the browser's install button for later, remembers the language for
 * the offline page, and in the installed app opens links of other sites in
 * the browser and colours the status bar like the current theme.
 */
export function PwaRuntime() {
  const locale = useLocale();

  useEffect(() => {
    startInstallCapture();
    if (!("serviceWorker" in navigator)) return;
    return whenIdle(() => {
      navigator.serviceWorker
        .register(SERVICE_WORKER_PATH, { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Blocked (private mode, tests): the app works the same without it.
        });
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Storage off: the offline page falls back to the browser's language.
    }
  }, [locale]);

  useEffect(() => {
    if (!isStandalone(window)) return;
    const root = document.documentElement;
    root.dataset.standalone = "";

    // A page of another site would open inside the app window with no way back: the browser takes it.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const href = externalHref(
        { href: anchor.getAttribute("href") ?? "", download: anchor.hasAttribute("download") },
        window.location.origin,
      );
      if (!href) return;
      event.preventDefault();
      window.open(href, "_blank", "noopener,noreferrer");
    };
    document.addEventListener("click", onClick);

    // The status bar of the app window follows the theme of the moment (the schedule, a custom theme).
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const paint = () => {
      const canvas = getComputedStyle(root).getPropertyValue("--color-canvas").trim();
      if (meta && canvas) meta.content = canvas;
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme", "style", "class"] });

    return () => {
      document.removeEventListener("click", onClick);
      observer.disconnect();
      delete root.dataset.standalone;
    };
  }, []);

  return null;
}

import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/constants";
import { APP_HOME_PATH } from "@/lib/routes";
import { PWA_COLORS } from "./colors";

/**
 * The web app manifest (32.5), one per language: /manifest/cs.webmanifest
 * and /manifest/en.webmanifest. The browser reads it without cookies, so
 * the language is in the address and every page links the one of its own
 * language. The id is the same in both: one app, whichever was installed.
 */

export const MANIFEST_LOCALES = ["cs", "en"] as const;
export type ManifestLocale = (typeof MANIFEST_LOCALES)[number];

export function manifestPath(locale: string): string {
  return `/manifest/${locale === "en" ? "en" : "cs"}.webmanifest`;
}

export const PWA_ICON_SIZES = [48, 72, 96, 128, 144, 152, 192, 256, 384, 512] as const;
export const PWA_MASKABLE_SIZES = [192, 512] as const;

/** The long-press shortcuts: the same addresses the app's quick actions use. */
export const PWA_SHORTCUTS = [
  { key: "newTask", url: "/app/ukoly-crm?new=task", icon: "task" },
  { key: "newContact", url: "/app/kontakty?new=contact", icon: "contact" },
  { key: "calendar", url: "/app/kalendar", icon: "calendar" },
  { key: "grady", url: "/app?grady=open", icon: "grady" },
] as const;

export type ManifestTexts = {
  description: string;
  shortcuts: Record<(typeof PWA_SHORTCUTS)[number]["key"], string>;
};

export function buildManifest(locale: ManifestLocale, texts: ManifestTexts): MetadataRoute.Manifest {
  return {
    id: APP_HOME_PATH,
    name: APP_NAME,
    short_name: APP_NAME,
    description: texts.description,
    lang: locale,
    dir: "ltr",
    start_url: APP_HOME_PATH,
    scope: "/",
    display: "standalone",
    display_override: ["standalone"],
    orientation: "any",
    background_color: PWA_COLORS.canvas,
    theme_color: PWA_COLORS.canvas,
    categories: ["business", "productivity"],
    icons: [
      ...PWA_ICON_SIZES.map((size) => ({
        src: `/pwa/icon-${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
        purpose: "any" as const,
      })),
      ...PWA_MASKABLE_SIZES.map((size) => ({
        src: `/pwa/maskable-${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
        purpose: "maskable" as const,
      })),
    ],
    shortcuts: PWA_SHORTCUTS.map((shortcut) => ({
      name: texts.shortcuts[shortcut.key],
      short_name: texts.shortcuts[shortcut.key],
      url: shortcut.url,
      icons: [{ src: `/pwa/shortcut-${shortcut.icon}.png`, sizes: "96x96", type: "image/png" }],
    })),
  };
}

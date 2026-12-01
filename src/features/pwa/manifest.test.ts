import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import cs from "@/locales/cs.json";
import en from "@/locales/en.json";
import { buildManifest, manifestPath, MANIFEST_LOCALES, PWA_SHORTCUTS } from "./manifest";
import { pwaMetadata } from "./metadata";
import { SPLASH_SCREENS, startupImages } from "./splash";

const ROOT = path.resolve(__dirname, "../../..");
const publicFile = (url: string) => path.join(ROOT, "public", url);

/** PNG width and height from its header. */
function pngSize(file: string): [number, number] {
  const data = readFileSync(file);
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

const TEXTS = { cs: cs.pwa.manifest, en: en.pwa.manifest };

describe("the web app manifest", () => {
  it.each(MANIFEST_LOCALES)("is installable in %s: name, start, standalone, icons 192 and 512, maskable", (locale) => {
    const manifest = buildManifest(locale, TEXTS[locale]);
    expect(manifest).toMatchObject({
      id: "/app",
      name: "Gradus",
      short_name: "Gradus",
      start_url: "/app",
      scope: "/",
      display: "standalone",
      lang: locale,
    });
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/);
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/);
    const icons = manifest.icons ?? [];
    for (const purpose of ["any", "maskable"]) {
      for (const size of ["192x192", "512x512"]) {
        expect(icons.some((icon) => icon.purpose === purpose && icon.sizes === size), `${purpose} ${size}`).toBe(true);
      }
    }
  });

  it("points only at icons that exist in the size it says", () => {
    const manifest = buildManifest("cs", TEXTS.cs);
    const files = [...(manifest.icons ?? []), ...(manifest.shortcuts ?? []).flatMap((item) => item.icons ?? [])];
    for (const icon of files) {
      const file = publicFile(icon.src);
      expect(existsSync(file), icon.src).toBe(true);
      const [width, height] = pngSize(file);
      expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
    }
  });

  it("has the four shortcuts with their names in both languages, into pages of the app", () => {
    expect(PWA_SHORTCUTS.map((item) => item.key)).toEqual(["newTask", "newContact", "calendar", "grady"]);
    for (const locale of MANIFEST_LOCALES) {
      const shortcuts = buildManifest(locale, TEXTS[locale]).shortcuts ?? [];
      expect(shortcuts).toHaveLength(4);
      for (const shortcut of shortcuts) {
        expect(shortcut.name.trim().length).toBeGreaterThan(0);
        expect(shortcut.url).toMatch(/^\/app(\/|\?|$)/);
      }
    }
  });

  it("is linked in the page's language", () => {
    expect(manifestPath("cs")).toBe("/manifest/cs.webmanifest");
    expect(manifestPath("en")).toBe("/manifest/en.webmanifest");
    expect(manifestPath("de")).toBe("/manifest/cs.webmanifest");
    expect(pwaMetadata("en").manifest).toBe("/manifest/en.webmanifest");
  });
});

describe("the iOS start screens", () => {
  it("have a picture of the right size for every screen, iPads also lying", () => {
    const images = startupImages();
    const landscape = SPLASH_SCREENS.filter((screen) => screen.landscape).length;
    expect(images).toHaveLength(SPLASH_SCREENS.length + landscape);
    expect(new Set(images.map((image) => image.media)).size).toBe(images.length);
    for (const image of images) {
      const file = publicFile(image.url);
      expect(existsSync(file), image.url).toBe(true);
      const [width, height] = pngSize(file);
      expect(image.url).toContain(`${width}x${height}`);
      expect(image.media).toContain(width > height ? "landscape" : "portrait");
    }
  });
});

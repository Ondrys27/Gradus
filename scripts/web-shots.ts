/**
 * Full-page screenshots of the public home page, for laying it next to the
 * design (docs/navrhy): desktop at 1440 px and phone at 390 px, Czech and
 * English. Against whatever server answers at WEB_SHOTS_BASE_URL (default
 * http://localhost:3000), written to docs/web/<WEB_SHOTS_DIR> (default
 * 2027-01) as PNG.
 *
 *   bun scripts/web-shots.ts
 *   WEB_SHOTS_BASE_URL=http://localhost:4487 bun scripts/web-shots.ts
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.WEB_SHOTS_BASE_URL ?? "http://localhost:3000";
const OUT_DIR = path.join(process.cwd(), "docs", "web", process.env.WEB_SHOTS_DIR ?? "2027-01");

const SHOTS = [
  { name: "uvod-1440-cs", path: "/", width: 1440, height: 900, mobile: false },
  { name: "uvod-1440-en", path: "/en", width: 1440, height: 900, mobile: false },
  { name: "uvod-390-cs", path: "/", width: 390, height: 844, mobile: true },
  { name: "uvod-390-en", path: "/en", width: 390, height: 844, mobile: true },
] as const;

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const shot of SHOTS) {
      const context = await browser.newContext({
        viewport: { width: shot.width, height: shot.height },
        deviceScaleFactor: 1,
        isMobile: shot.mobile,
        hasTouch: shot.mobile,
        // Everything in its final place: no motion waits for the scroll.
        reducedMotion: "reduce",
        locale: shot.path.startsWith("/en") ? "en-GB" : "cs-CZ",
      });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}${shot.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      const file = path.join(OUT_DIR, `${shot.name}.png`);
      await page.screenshot({ path: file, fullPage: true, type: "png" });
      console.log(`wrote ${path.relative(process.cwd(), file)}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

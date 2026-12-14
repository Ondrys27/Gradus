/**
 * Pictures and short recordings of how the app moves (35.2), at 1440 and
 * 390 px, into docs/pohyb/<before|after>/: the start of the app, a change
 * of section from the menu, the dashboard filling in and the numbers of
 * Finance. Makes a throw-away account (e2e-…@gradus.local, game mode, with
 * data) and removes it again. Needs the dev server on :3000 (or SHOT_BASE_URL).
 *
 *   bun scripts/motion-shots.ts before|after
 *
 * Each scene is recorded as WebM (Playwright's own recorder) and a few
 * frames of it are saved as PNG; the moments are fixed, so before and after
 * are comparable.
 */
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createAccount, deleteAccount, type Account } from "../tests/e2e/support/accounts";
import { seedData } from "../tests/e2e/support/mobile-seed";

const ROOT = process.cwd();
const BASE_URL = process.env.SHOT_BASE_URL ?? "http://localhost:3000";
const phase = process.argv[2] === "after" ? "after" : "before";
/** `--only telefon` / `--only pocitac`: one size only. */
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : undefined;
/** `--scene start`: one scene only (start · prechod · prehled · cisla). */
const onlyScene = process.argv.includes("--scene") ? process.argv[process.argv.indexOf("--scene") + 1] : undefined;
const OUT = path.join(ROOT, "docs/pohyb", phase);
const VIDEO_TMP = path.join(OUT, ".video");

const SIZES = {
  pocitac: { width: 1440, height: 900 },
  telefon: { width: 390, height: 844 },
} as const;

type Size = keyof typeof SIZES;

async function signIn(context: BrowserContext, account: Account) {
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/prihlaseni`);
  await page.locator("#login-email").fill(account.email);
  await page.locator("#login-password").fill(account.password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(/\/app(\/?$|\?)/, { timeout: 60_000 });
  await page.waitForTimeout(2_500);
  // Open every section once: the dev server compiles a page on its first visit.
  for (const route of ["/app/pipeline", "/app/finance", "/app/kalendar", "/app/ukoly-crm", "/app"]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" }).catch(() => {});
  }
  const state = await context.storageState();
  await page.close();
  return state;
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

/** Frames `ms` after `start`, taken while the scene plays. */
async function frames(page: Page, name: string, start: number, stops: number[]) {
  for (const at of stops) {
    const wait = start + at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await shot(page, `${name}-${String(at).padStart(4, "0")}ms`);
  }
}

async function scene(
  browser: Browser,
  state: Awaited<ReturnType<BrowserContext["storageState"]>>,
  size: Size,
  name: string,
  run: (page: Page) => Promise<void>,
) {
  if (onlyScene && onlyScene !== name) return;
  // Only the scene of the start opens the app cold (without the cookie of the start; the
  // server decides on the request, so clearing it in the document would come too late).
  // The other scenes keep it: they show a change of page in an app already open.
  const cookies = name === "start" ? state.cookies.filter((cookie) => cookie.name !== "gradus_started") : state.cookies;
  const context = await browser.newContext({
    viewport: SIZES[size],
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    storageState: { ...state, cookies },
    serviceWorkers: "block",
    recordVideo: { dir: VIDEO_TMP, size: SIZES[size] },
    // A fresh browser each time: the start of the app plays only on a cold start.
    ...(size === "telefon" ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  });
  await context.addInitScript(() => {
    try {
      window.sessionStorage.clear();
      // The screenshots stall the frames of the circle, so the device would count as weak
      // and the offer of the subtle level would sit in the pictures: taken as answered.
      window.localStorage.setItem("gradus.motion.offer", "kept");
    } catch {
      // nothing to set
    }
  });
  const page = await context.newPage();
  console.log(`${name} (${size})`);
  try {
    await run(page);
  } finally {
    const video = page.video();
    await context.close();
    if (video) {
      const file = await video.path();
      renameSync(file, path.join(OUT, `${name}-${size}.webm`));
      console.log(`  ${name}-${size}.webm`);
    }
  }
}

async function main() {
  mkdirSync(VIDEO_TMP, { recursive: true });
  const account = await createAccount({ label: `motion-${phase}`, mode: "game" });
  const browser = await chromium.launch();
  try {
    await seedData(account);
    const warm = await browser.newContext({ viewport: SIZES.pocitac, locale: "cs-CZ", timezoneId: "Europe/Prague" });
    const state = await signIn(warm, account);
    await warm.close();

    const sizes = (Object.keys(SIZES) as Size[]).filter((size) => !only || size === only);
    for (const size of sizes) {
      await scene(browser, state, size, "start", async (page) => {
        // The clock starts when the first HTML (with the plate) arrives, not when the page has loaded.
        await page.goto(`${BASE_URL}/app`, { waitUntil: "commit" });
        const started = Date.now();
        await frames(page, `start-${size}`, started, [250, 500, 800, 1200, 2500]);
      });

      await scene(browser, state, size, "prechod", async (page) => {
        // The bar of a phone holds Přehled · Milníky · Pipeline · Kalendář; the menu of a computer all sections.
        const [from, to] = size === "telefon" ? ["/app/pipeline", "/app/kalendar"] : ["/app/pipeline", "/app/finance"];
        await page.goto(`${BASE_URL}${from}`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1_500);
        const target = page.locator(`${size === "telefon" ? "nav.fixed" : "aside"} a[href="${to}"]`).first();
        if ((await target.count()) === 0) {
          await page.goto(`${BASE_URL}${to}`);
        } else {
          // Next's dev tools badge sits over the bottom left of a phone; the click goes through.
          await target.click({ force: true });
        }
        const started = Date.now();
        await frames(page, `prechod-${size}`, started, [80, 160, 320, 600, 1200]);
      });

      await scene(browser, state, size, "prehled", async (page) => {
        await page.goto(`${BASE_URL}/app/ukoly-crm`, { waitUntil: "networkidle" });
        await page.waitForTimeout(1_000);
        const target = page.locator(`${size === "telefon" ? "nav.fixed" : "aside nav"} a[href="/app"]`).first();
        if ((await target.count()) === 0) await page.goto(`${BASE_URL}/app`);
        else await target.click({ force: true });
        const started = Date.now();
        await frames(page, `prehled-${size}`, started, [120, 300, 600, 1500]);
      });

      await scene(browser, state, size, "cisla", async (page) => {
        await page.goto(`${BASE_URL}/app/finance?tab=overview`);
        const started = Date.now();
        await frames(page, `cisla-${size}`, started, [400, 700, 1000, 2500]);
      });
    }
  } finally {
    await browser.close();
    await deleteAccount(account.id);
    for (const leftover of readdirSync(VIDEO_TMP)) rmSync(path.join(VIDEO_TMP, leftover), { force: true });
    rmSync(VIDEO_TMP, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

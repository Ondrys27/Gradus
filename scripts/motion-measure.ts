/**
 * Measures how the motion of 35.2 runs on a phone of the middle class: Chrome
 * with the CPU slowed 4× (CDP Emulation.setCPUThrottlingRate), 390 × 844.
 * For each scene it counts the frames while the motion plays (frames per
 * second from requestAnimationFrame) and the long tasks (PerformanceObserver
 * "longtask", over 50 ms) during it. Writes a Markdown table to stdout and,
 * with --out, a JSON. Needs the dev server on :3000 (or SHOT_BASE_URL; a
 * production build gives the real numbers, the dev server a rough picture).
 *
 *   bun scripts/motion-measure.ts [--out docs/pohyb/vykon.json] [--cpu 4]
 */
import { writeFileSync } from "node:fs";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { createAccount, deleteAccount, type Account } from "../tests/e2e/support/accounts";
import { seedData } from "../tests/e2e/support/mobile-seed";

const BASE_URL = process.env.SHOT_BASE_URL ?? "http://localhost:3000";
const args = process.argv.slice(2);
const arg = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};
const OUT = arg("out");
const CPU = Number(arg("cpu") ?? 4);
const PHONE = { width: 390, height: 844 };

type Sample = { scene: string; ms: number; frames: number; fps: number; longTasks: number; longestMs: number };

declare global {
  interface Window {
    __motionProbe?: { start: () => void; stop: () => { ms: number; frames: number; longTasks: number; longestMs: number } };
  }
}

function probeScript() {
  let frames = 0;
  let startedAt = 0;
  let raf = 0;
  let longTasks = 0;
  let longest = 0;
  let observer: PerformanceObserver | null = null;
  const tick = () => {
    frames += 1;
    raf = requestAnimationFrame(tick);
  };
  window.__motionProbe = {
    start: () => {
      frames = 0;
      longTasks = 0;
      longest = 0;
      startedAt = performance.now();
      raf = requestAnimationFrame(tick);
      try {
        observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            longTasks += 1;
            longest = Math.max(longest, entry.duration);
          }
        });
        observer.observe({ type: "longtask", buffered: false });
      } catch {
        observer = null;
      }
    },
    stop: () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      return { ms: performance.now() - startedAt, frames, longTasks, longestMs: Math.round(longest) };
    },
  };
}

/** A tap on the bar of the phone (Přehled · Milníky · Pipeline · Kalendář); a section missing from it opens by address. */
async function tapSection(page: Page, href: string) {
  const link = page.locator(`nav.fixed a[href="${href}"]`).first();
  if ((await link.count()) > 0) await link.click({ force: true });
  else await page.goto(`${BASE_URL}${href}`, { waitUntil: "commit" });
}

async function measure(page: Page, scene: string, ms: number, run: () => Promise<void>): Promise<Sample> {
  await page.evaluate(() => window.__motionProbe!.start());
  await run();
  await page.waitForTimeout(ms);
  const result = await page.evaluate(() => window.__motionProbe!.stop());
  const fps = result.ms > 0 ? Math.round((result.frames / result.ms) * 1000) : 0;
  return { scene, ms: Math.round(result.ms), frames: result.frames, fps, longTasks: result.longTasks, longestMs: result.longestMs };
}

async function signIn(context: BrowserContext, account: Account) {
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/prihlaseni`);
  await page.locator("#login-email").fill(account.email);
  await page.locator("#login-password").fill(account.password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(/\/app(\/?$|\?)/, { timeout: 60_000 });
  await page.waitForTimeout(2_500);
  for (const route of ["/app/pipeline", "/app/kalendar", "/app/finance?tab=overview", "/app"]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" }).catch(() => {});
  }
  const state = await context.storageState();
  await page.close();
  return state;
}

async function main() {
  // Tool mode: nothing is locked, so every section of the bar is a link and a tap stays on the page
  // (a full load would replace the document and the probe with it).
  const account = await createAccount({ label: "motion-measure", mode: "tool" });
  const browser = await chromium.launch();
  const samples: Sample[] = [];
  try {
    await seedData(account);
    const warm = await browser.newContext({ viewport: PHONE, locale: "cs-CZ", timezoneId: "Europe/Prague", isMobile: true, hasTouch: true });
    const state = await signIn(warm, account);
    await warm.close();

    const context = await browser.newContext({
      viewport: PHONE,
      locale: "cs-CZ",
      timezoneId: "Europe/Prague",
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      storageState: state,
      serviceWorkers: "block",
    });
    await context.addInitScript(probeScript);
    await context.addInitScript(() => {
      document.cookie = "gradus_started=; max-age=0; path=/";
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });

    // The start: the plate stands in the first HTML; the probe starts with the page.
    await page.goto(`${BASE_URL}/app`, { waitUntil: "commit" });
    samples.push(await measure(page, "start (1,3 s od načtení)", 1_300, async () => {}));
    await page.waitForTimeout(1_000);

    samples.push(
      await measure(page, "přechod Přehled → Pipeline", 700, async () => {
        await tapSection(page, "/app/pipeline");
      }),
    );
    await page.waitForTimeout(800);
    samples.push(
      await measure(page, "přechod Pipeline → Kalendář", 700, async () => {
        await tapSection(page, "/app/kalendar");
      }),
    );
    await page.waitForTimeout(800);
    samples.push(
      await measure(page, "návrat na Přehled (widgety po řadách)", 700, async () => {
        await tapSection(page, "/app");
      }),
    );
    await page.waitForTimeout(800);
    // A full load: the probe starts with the new document, once its first HTML is there.
    await page.goto(`${BASE_URL}/app/finance?tab=overview`, { waitUntil: "commit" });
    samples.push(await measure(page, "Finance → Přehled (čísla a graf, 0,9 s od načtení)", 900, async () => {}));
    await context.close();
  } finally {
    await browser.close();
    await deleteAccount(account.id);
  }

  const rows = samples.map(
    (s) => `| ${s.scene} | ${s.ms} | ${s.frames} | ${s.fps} | ${s.longTasks} | ${s.longestMs} |`,
  );
  const table = [
    `| scéna | měřeno (ms) | snímků | fps | dlouhé úlohy > 50 ms | nejdelší (ms) |`,
    `|---|---|---|---|---|---|`,
    ...rows,
  ].join("\n");
  console.log(`CPU ×${CPU}, ${PHONE.width}×${PHONE.height}, ${BASE_URL}\n`);
  console.log(table);
  if (OUT) writeFileSync(OUT, JSON.stringify({ cpu: CPU, baseUrl: BASE_URL, samples }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

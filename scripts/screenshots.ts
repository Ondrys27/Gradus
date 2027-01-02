/**
 * Real screenshots of the app for the marketing website, taken from the demo
 * account (`bun run demo:seed` first, ideally the same day: the seed puts
 * tasks, calls and a bit of call time on "today"). Writes WebP files at 2×
 * resolution to /public/screenshots, which Screenshot
 * (src/features/marketing/home/screenshot.tsx) then shows instead of the
 * stand-in: the dashboard at 1440×900 and at 390×844.
 *
 *   bun run screenshots
 *
 * The page's clock is fixed at 8:40 of the current day in the demo's time
 * zone, so the greeting says good morning whatever time the script runs;
 * the data stays today's. Grady's day summary is marked as done for the day
 * before the shot, so nothing flies over the dashboard.
 *
 * Runs against a production build (`bun run build` + `bun run start`) on
 * its own port, never the dev server — dev mode is slower and shows its own
 * overlay, neither of which belongs in a marketing screenshot. Reuses a
 * server already answering at SCREENSHOT_BASE_URL (handy while iterating)
 * and otherwise builds and starts one, stopping it again at the end. Needs
 * the demo account to already exist and the service key in the environment.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { Database } from "../src/types/database";

const PORT = process.env.SCREENSHOT_PORT ?? "4487";
const BASE_URL = process.env.SCREENSHOT_BASE_URL ?? `http://localhost:${PORT}`;
const DEMO_EMAIL = "demo@gradus.local";
const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD ?? "GradusDemo#2026";
const DEMO_TIME_ZONE = "Europe/Prague";
const OUT_DIR = path.join(process.cwd(), "public", "screenshots");

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const SCALE = 2;
/** The wall-clock time of the shot in the demo's zone: a morning. */
const SHOT_HOUR = 8;
const SHOT_MINUTE = 40;

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")} exited ${code}`)),
    );
  });
}

async function waitForServer(url: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.status < 500) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

async function ensureServer(): Promise<ChildProcess | null> {
  if (await waitForServer(BASE_URL, 2000)) {
    console.log(`Using the production server already running at ${BASE_URL}.`);
    return null;
  }
  console.log("Building the app…");
  await run("bun", ["run", "build"]);
  console.log(`Starting the production server on port ${PORT}…`);
  const child = spawn("bun", ["run", "start", "--", "-p", PORT], { stdio: "inherit" });
  const up = await waitForServer(BASE_URL, 60_000);
  if (!up) {
    child.kill();
    throw new Error(`The production server never answered at ${BASE_URL}.`);
  }
  return child;
}

/** Today's date in the demo's zone and the instant of the shot's wall-clock time. */
function shotMoment(): { today: string; at: Date } {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: DEMO_TIME_ZONE }).format(new Date());
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DEMO_TIME_ZONE,
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const localHour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const offset = (localHour - new Date().getUTCHours() + 24) % 24;
  const at = new Date(`${today}T00:00:00Z`);
  at.setUTCHours(SHOT_HOUR - offset, SHOT_MINUTE, 0, 0);
  return { today, at };
}

/** Grady's summary for the day is done, so he stays in his corner during the shot. */
async function settleDemoForToday(today: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secretKey) {
    console.warn("No service key in the environment: Grady's day summary may fly in.");
    return;
  }
  const admin = createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: users, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) throw error;
  const demo = users.users.find((user) => user.email === DEMO_EMAIL);
  if (!demo) throw new Error(`${DEMO_EMAIL} does not exist; run bun run demo:seed first.`);
  const { error: updateError } = await admin
    .from("profiles")
    .update({ last_daily_brief_on: today })
    .eq("id", demo.id);
  if (updateError) throw updateError;
}

async function waitSettled(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  // React Query settling, widgets arriving (reduced motion shortens the
  // animations, but a moment more is safer than zero).
  await page.waitForTimeout(1500);
}

async function saveWebp(buffer: Buffer, name: string) {
  const file = path.join(OUT_DIR, `${name}.webp`);
  await sharp(buffer).webp({ quality: 82 }).toFile(file);
  console.log(`  wrote ${path.relative(process.cwd(), file)}`);
}

async function login(page: Page) {
  await page.goto(`${BASE_URL}/prihlaseni`, { waitUntil: "networkidle" });
  await page.locator('input[name="email"]').fill(DEMO_EMAIL);
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/app", { timeout: 20_000 });
  await waitSettled(page);
}

async function shootDashboard(context: BrowserContext, at: Date, name: string) {
  const page = await context.newPage();
  await login(page);
  // The page's clock: a morning of the current day (timers keep running).
  await page.clock.setFixedTime(at);
  await page.goto(`${BASE_URL}/app`, { waitUntil: "networkidle" });
  await waitSettled(page);
  await saveWebp(await page.screenshot({ type: "png" }), name);
  await page.close();
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const { today, at } = shotMoment();
  await settleDemoForToday(today);
  const devServer = await ensureServer();

  const browser = await chromium.launch();
  try {
    const shared = { deviceScaleFactor: SCALE, colorScheme: "dark", reducedMotion: "reduce", locale: "cs-CZ" } as const;

    const desktop = await browser.newContext({ ...shared, viewport: DESKTOP });
    await shootDashboard(desktop, at, "dashboard");
    await desktop.close();

    const mobile = await browser.newContext({ ...shared, viewport: MOBILE, isMobile: true, hasTouch: true });
    await shootDashboard(mobile, at, "dashboard-mobile");
    await mobile.close();
  } finally {
    await browser.close();
    devServer?.kill();
  }

  console.log("Done.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

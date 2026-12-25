/**
 * Screenshots for the simplification proposal (36.10, docs/ucesani.md): every
 * section, the header menus, the first dialogs and the settings as a brand-new
 * owner (tool mode and game mode at level 1) and as a cold-calling worker, at
 * 1440 and 390 px, into docs/ucesani/. Makes throw-away accounts
 * (e2e-…@gradus.local) and removes them again. Needs the dev server on :3000
 * (or SHOT_BASE_URL).
 *
 *   bun scripts/ucesani-shots.ts [owner|game|worker] [name]
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  admin,
  createAccount,
  deleteAccount,
  signIn,
  skipCompanyTutorial,
  type Account,
} from "../tests/e2e/support/accounts";
import { templateGrants } from "../src/features/workers/permissions-catalog";

const ROOT = process.cwd();
const BASE_URL = process.env.SHOT_BASE_URL ?? "http://localhost:3000";
const OUT = path.join(ROOT, "docs/ucesani");
const onlyWho = process.argv[2];
const only = process.argv[3];

/** A shot: open the page, optionally click through to a menu or dialog, then capture. */
type Shot = {
  name: string;
  href: string;
  /** Selectors clicked in order before the capture (first visible match). */
  clicks?: string[];
  /** Only on this viewport. */
  on?: "desktop" | "mobile";
  fullPage?: boolean;
};

const OWNER_SHOTS: Shot[] = [
  { name: "dashboard", href: "/app" },
  { name: "dashboard-full", href: "/app", fullPage: true },
  { name: "dashboard-edit", href: "/app", clicks: ['[data-tutorial="dashboard-edit"]'] },
  { name: "dashboard-gallery", href: "/app", clicks: ['[data-tutorial="dashboard-edit"]', '[data-tutorial="dashboard-add-widget"]'] },
  { name: "account-menu", href: "/app", clicks: ['[data-tour="account"]'] },
  { name: "grady-panel", href: "/app", clicks: ['[data-tutorial="grady-button"]'] },
  { name: "search", href: "/app", clicks: ['[data-tour="search"]'], on: "desktop" },
  { name: "more-panel", href: "/app", clicks: ['nav button:has-text("Více")'], on: "mobile" },
  { name: "milestones", href: "/app/milniky" },
  { name: "milestones-more", href: "/app/milniky", clicks: ['[data-tutorial="milestones-more"]'] },
  { name: "milestone-new", href: "/app/milniky", clicks: ['[data-tutorial="milestone-new"]'] },
  { name: "notes", href: "/app/poznamky" },
  { name: "notes-new-menu", href: "/app/poznamky", clicks: ['[data-tutorial="note-new-menu"]'] },
  { name: "contacts", href: "/app/kontakty" },
  { name: "contacts-more", href: "/app/kontakty", clicks: ['[data-tutorial="contacts-more"]'] },
  { name: "contact-new", href: "/app/kontakty", clicks: ['[data-tutorial="contact-new"]'] },
  { name: "cold-calling", href: "/app/cold-calling" },
  { name: "cold-calling-full", href: "/app/cold-calling", fullPage: true },
  { name: "pipeline", href: "/app/pipeline" },
  { name: "pipeline-more", href: "/app/pipeline", clicks: ['[data-tutorial="pipeline-more"]'] },
  { name: "pipeline-filters", href: "/app/pipeline", clicks: ['[data-tutorial="pipeline-filters"]'] },
  { name: "deal-new", href: "/app/pipeline", clicks: ['[data-tutorial="pipeline-new-deal"]'] },
  { name: "price-lists", href: "/app/pipeline/ceniky" },
  { name: "tasks", href: "/app/ukoly-crm" },
  { name: "task-new", href: "/app/ukoly-crm", clicks: ['[data-tutorial="task-new"]'] },
  { name: "tasks-filters", href: "/app/ukoly-crm", clicks: ['[data-tutorial="crm-task-filters"]'] },
  { name: "calendar", href: "/app/kalendar" },
  { name: "calendar-new", href: "/app/kalendar", clicks: ['[data-tutorial="calendar-new"]'] },
  { name: "scheduler", href: "/app/planovac" },
  { name: "scheduler-availability", href: "/app/planovac?tab=availability" },
  { name: "finance-month", href: "/app/finance" },
  { name: "finance-transactions", href: "/app/finance?tab=transactions" },
  { name: "finance-recurring", href: "/app/finance?tab=recurring" },
  { name: "finance-invoices", href: "/app/finance?tab=invoices" },
  { name: "finance-offers", href: "/app/finance?tab=offers" },
  { name: "finance-overview", href: "/app/finance?tab=overview" },
  { name: "company", href: "/app/firma" },
  { name: "company-full", href: "/app/firma", fullPage: true },
  { name: "company-groups", href: "/app/firma?tab=groups" },
  { name: "company-rewards", href: "/app/firma?tab=rewards" },
  { name: "messages", href: "/app/zpravy" },
  { name: "settings", href: "/app/nastaveni", fullPage: true },
  { name: "settings-account", href: "/app/nastaveni/ucet", fullPage: true },
  { name: "settings-appearance", href: "/app/nastaveni/vzhled", fullPage: true },
  { name: "settings-grady", href: "/app/nastaveni/grady", fullPage: true },
  { name: "settings-notifications", href: "/app/nastaveni/oznameni", fullPage: true },
  { name: "settings-integrations", href: "/app/nastaveni/integrace", fullPage: true },
  { name: "settings-app", href: "/app/nastaveni/aplikace", fullPage: true },
  { name: "settings-work", href: "/app/nastaveni/prace", fullPage: true },
  { name: "settings-calendar", href: "/app/nastaveni/kalendar", fullPage: true },
  { name: "settings-plan", href: "/app/nastaveni/predplatne", fullPage: true },
  { name: "settings-privacy", href: "/app/nastaveni/soukromi", fullPage: true },
];

/** A game-mode owner at level 1: what is locked in the menu. */
const GAME_SHOTS: Shot[] = [
  { name: "dashboard", href: "/app" },
  { name: "more-panel", href: "/app", clicks: ['nav button:has-text("Více")'], on: "mobile" },
  { name: "milestones", href: "/app/milniky" },
];

const WORKER_SHOTS: Shot[] = [
  { name: "dashboard", href: "/app" },
  { name: "dashboard-full", href: "/app", fullPage: true },
  { name: "more-panel", href: "/app", clicks: ['nav button:has-text("Více")'], on: "mobile" },
  { name: "cold-calling", href: "/app/cold-calling" },
  { name: "cold-calling-full", href: "/app/cold-calling", fullPage: true },
  { name: "tasks", href: "/app/ukoly-crm" },
  { name: "notes", href: "/app/poznamky" },
  { name: "messages", href: "/app/zpravy" },
  { name: "rewards", href: "/app/odmeny" },
  { name: "company", href: "/app/firma" },
  { name: "account-menu", href: "/app", clicks: ['[data-tour="account"]'] },
  { name: "grady-panel", href: "/app", clicks: ['[data-tutorial="grady-button"]'] },
  { name: "settings", href: "/app/nastaveni", fullPage: true },
];

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(900);
}

async function shootAll(
  context: BrowserContext,
  who: string,
  shots: Shot[],
  viewport: "desktop" | "mobile",
) {
  const suffix = viewport === "desktop" ? "1440" : "390";
  const page = await context.newPage();
  for (const shot of shots) {
    if (only && shot.name !== only) continue;
    if (shot.on && shot.on !== viewport) continue;
    await page.goto(`${BASE_URL}${shot.href}`, { waitUntil: "networkidle" }).catch(() => {});
    await settle(page);
    let ok = true;
    for (const selector of shot.clicks ?? []) {
      const target = page.locator(selector).locator("visible=true").first();
      try {
        await target.waitFor({ state: "visible", timeout: 8_000 });
        await target.click();
        await page.waitForTimeout(700);
      } catch {
        ok = false;
        console.log(`  ! ${who}-${shot.name}-${suffix}: ${selector} not found`);
        break;
      }
    }
    if (!ok) continue;
    const file = `${who}-${shot.name}-${suffix}.png`;
    await page.screenshot({ path: path.join(OUT, file), fullPage: shot.fullPage ?? false });
    console.log(`  ${file}`);
    await page.keyboard.press("Escape").catch(() => {});
  }
  await page.close();
}

async function shootBoth(browser: Browser, account: Account, who: string, shots: Shot[]) {
  const desktop = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  const page = await desktop.newPage();
  await signIn(page, account);
  await page.close();
  await shootAll(desktop, who, shots, "desktop");
  const state = await desktop.storageState();
  await desktop.close();
  const mobile = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    colorScheme: "dark",
    reducedMotion: "reduce",
    storageState: state,
  });
  await shootAll(mobile, who, shots, "mobile");
  await mobile.close();
}

/** A worker of the owner with the Cold caller template, as the owner's dialog would make them. */
async function makeWorker(owner: Account, person: Account) {
  const db = admin();
  const { data: worker, error } = await db
    .from("workers")
    .insert({
      owner_id: owner.id,
      user_id: person.id,
      name: "E2E Volající",
      email: person.email,
      status: "active",
    })
    .select("id")
    .single();
  if (error) throw error;
  const grants = templateGrants("coldCaller");
  const rows = Object.entries(grants).flatMap(([section, actions]) =>
    (actions ?? []).map((action) => ({
      owner_id: owner.id,
      worker_id: worker.id,
      section,
      action,
      allowed: true,
    })),
  );
  const { error: grantsError } = await db.from("worker_permission_grants").insert(rows);
  if (grantsError) throw grantsError;
  await skipCompanyTutorial(person.id, owner.id);
}

/** A game-mode account at level 1: nothing unlocked yet (the helper unlocks everything). */
async function lockEverything(account: Account) {
  const db = admin();
  const { error } = await db.from("unlocks").delete().eq("user_id", account.id);
  if (error) throw error;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const made: Account[] = [];
  try {
    if (!onlyWho || onlyWho === "owner") {
      const owner = await createAccount({ label: "shotsuc-owner", mode: "tool" });
      made.push(owner);
      console.log("Owner (tool):");
      await shootBoth(browser, owner, "owner", OWNER_SHOTS);
    }
    if (!onlyWho || onlyWho === "game") {
      const gamer = await createAccount({ label: "shotsuc-game", mode: "game" });
      made.push(gamer);
      await lockEverything(gamer);
      console.log("Owner (game, level 1):");
      await shootBoth(browser, gamer, "game", GAME_SHOTS);
    }
    if (!onlyWho || onlyWho === "worker") {
      const owner = await createAccount({ label: "shotsuc-boss", mode: "tool" });
      const person = await createAccount({ label: "shotsuc-caller", mode: "tool" });
      made.push(owner, person);
      await makeWorker(owner, person);
      console.log("Worker (cold caller):");
      await shootBoth(browser, person, "worker", WORKER_SHOTS);
    }
  } finally {
    await browser.close();
    for (const account of made.reverse()) await deleteAccount(account.id);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

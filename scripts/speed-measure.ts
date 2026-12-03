/**
 * Measures how fast the app answers (35.1) and writes the tables of
 * docs/rychlost/pred.md and po.md:
 *
 *   NEXT_DIST_DIR=.next-speed bun run build
 *   NEXT_DIST_DIR=.next-speed bunx next start -p 3200
 *   bun scripts/speed-measure.ts --out /tmp/speed/after.json [--runs 3]
 *   bun scripts/speed-measure.ts --table before.json [after.json]   (Markdown for docs/rychlost)
 *
 * Against a production build (never `next dev`, which compiles pages on the
 * first visit). A throw-away account e2e-speed-…@gradus.local with a few
 * contacts, a deal, tasks, an event, a milestone and notes is made and removed
 * again. Each measurement runs without a limit and with Chrome's "Fast 4G"
 * (60 ms more per round trip, 9 Mbit/s); the medians of `--runs` rounds go
 * to the JSON and the console.
 */
import { writeFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createAccount, deleteAccount, type Account } from "../tests/e2e/support/accounts";
import { seedData } from "../tests/e2e/support/mobile-seed";
import {
  FAST_4G,
  installSpeedProbe,
  measureClick,
  measureOpen,
  median,
  menuItem,
  otherNote,
  seedSpeedNotes,
  SPEED_SECTIONS,
  throttle,
  type Timing,
} from "../tests/e2e/support/speed";

const BASE_URL = process.env.SPEED_BASE_URL ?? "http://localhost:3200";
const args = process.argv.slice(2);
const arg = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};
const RUNS = Number(arg("runs") ?? 3);
const OUT = arg("out") ?? "/tmp/speed/result.json";
/** A person rests the pointer on a menu item a moment before clicking it. */
const HOVER_MS = 150;
const VIEWPORT = { width: 1440, height: 900 };

type Network = "none" | "fast4g";
type Result = {
  start: Record<Network, { cold: number; warm: number }>;
  sections: Record<Network, Record<string, { first: Timing; again: Timing }>>;
  details: Record<Network, Record<string, number>>;
};

async function signIn(browser: Browser, account: Account) {
  const context = await browser.newContext({ baseURL: BASE_URL, viewport: VIEWPORT, locale: "cs-CZ", timezoneId: "Europe/Prague" });
  const page = await context.newPage();
  await page.goto("/prihlaseni");
  await page.locator("#login-email").fill(account.email);
  await page.locator("#login-password").fill(account.password);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL(/\/app(\/?$|\?)/, { timeout: 60_000 });
  // Let the first day's things settle (daily XP, the dashboard written once).
  await page.waitForTimeout(3_000);
  const state = await context.storageState();
  await context.close();
  return state;
}

type State = Awaited<ReturnType<typeof signIn>>;

async function newContext(browser: Browser, state: State): Promise<BrowserContext> {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: VIEWPORT,
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    storageState: state,
    serviceWorkers: "block",
  });
  await installSpeedProbe(context);
  return context;
}

const dashboardProbe = SPEED_SECTIONS[0]!.probe!;

async function measureStart(browser: Browser, state: State, network: Network) {
  const cold: number[] = [];
  const warm: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    const context = await newContext(browser, state);
    const page = await context.newPage();
    await throttle(page, network === "fast4g" ? FAST_4G : null);
    cold.push(await measureOpen(page, "/app", dashboardProbe));
    await page.waitForTimeout(1_500);
    warm.push(await measureOpen(page, "/app", dashboardProbe));
    await context.close();
  }
  return { cold: median(cold), warm: median(warm) };
}

async function settle(page: Page) {
  await page.waitForLoadState("load");
  await page.waitForTimeout(2_000);
}

async function measureSections(browser: Browser, state: State, network: Network) {
  const first: Record<string, Timing[]> = {};
  const again: Record<string, Timing[]> = {};
  for (let run = 0; run < RUNS; run += 1) {
    const context = await newContext(browser, state);
    const page = await context.newPage();
    await throttle(page, network === "fast4g" ? FAST_4G : null);
    await measureOpen(page, "/app", dashboardProbe);
    await settle(page);
    for (const round of [first, again]) {
      // From the dashboard through the menu in its order, then back to the dashboard.
      for (const section of [...SPEED_SECTIONS.slice(1), SPEED_SECTIONS[0]!]) {
        const timing = await measureClick(
          page,
          menuItem(page, section.path),
          { ...section.probe, path: section.path },
          { hoverMs: HOVER_MS },
        );
        (round[section.key] ??= []).push(timing);
        // A person reads a moment before moving on.
        await page.waitForTimeout(600);
      }
    }
    await context.close();
  }
  const summary: Result["sections"][Network] = {};
  for (const section of SPEED_SECTIONS) {
    const pick = (list: Timing[]) => ({
      firstChange: median(list.map((timing) => timing.firstChange)),
      content: median(list.map((timing) => timing.content)),
    });
    summary[section.key] = { first: pick(first[section.key]!), again: pick(again[section.key]!) };
  }
  return summary;
}

async function measureDetails(browser: Browser, state: State, network: Network) {
  const times: Record<string, number[]> = { deal: [], task: [], note: [], widget: [] };
  for (let run = 0; run < RUNS; run += 1) {
    const context = await newContext(browser, state);
    const page = await context.newPage();
    await throttle(page, network === "fast4g" ? FAST_4G : null);

    await measureOpen(page, "/app", dashboardProbe);
    await settle(page);
    const widget = page.locator('[data-testid="widget"] button[aria-haspopup="dialog"]').first();
    times.widget!.push(
      (await measureClick(page, widget, { ready: '[role="dialog"]', scope: '[role="dialog"]' }, { hoverMs: HOVER_MS })).content,
    );
    await page.keyboard.press("Escape");

    await measureOpen(page, "/app/pipeline", { ready: '[data-tutorial="deal-card"]' });
    await settle(page);
    const deal = page.locator('[data-tutorial="deal-card"]').first();
    times.deal!.push(
      (
        await measureClick(
          page,
          deal,
          { ready: '[role="dialog"]', scope: '[role="dialog"]' },
          { hoverMs: HOVER_MS },
        )
      ).content,
    );
    await page.keyboard.press("Escape");

    await measureOpen(page, "/app/ukoly-crm");
    await settle(page);
    const task = page.locator('[data-tutorial="crm-task-row"] button').first();
    times.task!.push(
      (await measureClick(page, task, { ready: '[role="dialog"]', scope: '[role="dialog"]' }, { hoverMs: HOVER_MS })).content,
    );
    await page.keyboard.press("Escape");

    await measureOpen(page, "/app/poznamky");
    await settle(page);
    await page.locator('[data-tutorial="note-item"][aria-current="true"]').waitFor();
    const note = await otherNote(page);
    times.note!.push(
      (await measureClick(page, note.item, { ready: ".ProseMirror", text: note.text }, { hoverMs: HOVER_MS })).content,
    );
    await context.close();
  }
  return Object.fromEntries(Object.entries(times).map(([key, list]) => [key, median(list)]));
}

async function seed(account: Account) {
  await seedData(account);
  // Two notes with a body, so opening the other one is a real change of the editor.
  await seedSpeedNotes(account);
}

async function main() {
  const account = await createAccount({ label: "speed" });
  const browser = await chromium.launch();
  try {
    await seed(account);
    const state = await signIn(browser, account);
    const result: Result = {
      start: {} as Result["start"],
      sections: {} as Result["sections"],
      details: {} as Result["details"],
    };
    for (const network of ["none", "fast4g"] as const) {
      console.log(`· ${network}: start`);
      result.start[network] = await measureStart(browser, state, network);
      console.log(`· ${network}: sections`);
      result.sections[network] = await measureSections(browser, state, network);
      console.log(`· ${network}: details`);
      result.details[network] = await measureDetails(browser, state, network);
    }
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
    await deleteAccount(account.id);
  }
}

const LABELS: Record<string, string> = {
  dashboard: "Přehled",
  tasks: "Úkoly",
  calendar: "Kalendář",
  contacts: "Kontakty",
  coldCalling: "Cold Calling",
  pipeline: "Pipeline",
  scheduler: "Plánovač",
  milestones: "Milníky",
  notes: "Poznámky",
  finance: "Finance",
  workers: "Správa firmy",
  messages: "Zprávy",
  deal: "Detail obchodu",
  task: "Detail úkolu",
  note: "Poznámka",
  widget: "Widget",
};

/** One cell: a measurement alone, or before → after. */
function cell(before: number, after?: number) {
  return after === undefined ? `${before}` : `${before} → **${after}**`;
}

/** The tables of docs/rychlost from one result, or two compared (before → after), in ms. */
function table(before: Result, after?: Result): string {
  const lines: string[] = [];
  lines.push("### Otevření aplikace (ms do obsahu přehledu)", "", "| | studený start | teplý start |", "|---|---|---|");
  for (const network of ["none", "fast4g"] as const) {
    const a = before.start[network];
    const b = after?.start[network];
    lines.push(`| ${network === "none" ? "bez omezení" : "rychlé 4G"} | ${cell(a.cold, b?.cold)} | ${cell(a.warm, b?.warm)} |`);
  }
  for (const network of ["none", "fast4g"] as const) {
    lines.push(
      "",
      `### Klik v menu, ${network === "none" ? "bez omezení" : "rychlé 4G"} (ms: první změna / obsah)`,
      "",
      "| sekce | první návštěva: změna | první návštěva: obsah | návrat: změna | návrat: obsah |",
      "|---|---|---|---|---|",
    );
    for (const [key, a] of Object.entries(before.sections[network])) {
      const b = after?.sections[network][key];
      lines.push(
        `| ${LABELS[key] ?? key} | ${cell(a.first.firstChange, b?.first.firstChange)} | ${cell(a.first.content, b?.first.content)} | ${cell(a.again.firstChange, b?.again.firstChange)} | ${cell(a.again.content, b?.again.content)} |`,
      );
    }
  }
  lines.push("", "### Otevření detailu (ms do obsahu)", "", "| | bez omezení | rychlé 4G |", "|---|---|---|");
  for (const key of Object.keys(before.details.none)) {
    lines.push(
      `| ${LABELS[key] ?? key} | ${cell(before.details.none[key]!, after?.details.none[key])} | ${cell(before.details.fast4g[key]!, after?.details.fast4g[key])} |`,
    );
  }
  return lines.join("\n");
}

if (args[0] === "--table") {
  const { readFileSync } = await import("node:fs");
  const read = (file: string | undefined) => (file ? (JSON.parse(readFileSync(file, "utf8")) as Result) : undefined);
  console.log(table(read(args[1])!, read(args[2])));
} else {
  await main();
}

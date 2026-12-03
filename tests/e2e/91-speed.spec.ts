import { SPEED_BUDGET, speedLimit } from "../../src/lib/speed-budget";
import { signIn } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { seedData } from "./support/mobile-seed";
import {
  installSpeedProbe,
  measureClick,
  measureOpen,
  menuItem,
  otherNote,
  seedSpeedNotes,
  SPEED_NOTES,
  SPEED_SECTIONS,
  type Timing,
} from "./support/speed";

/**
 * The speed budget (35.1, CLAUDE.md → Rozhraní → Rychlost) with a margin:
 * a menu click starts drawing the section at once and shows its content soon
 * after, a deal and a note open quickly, and the app opens in time.
 *   bun run e2e:rychlost
 * The real check runs against a production build (E2E_BUILD=1, see
 * playwright.config.ts): the budget × 2. In the ordinary run against the dev
 * server it only catches a gross slowdown (× 10, speedLimit). Each section is measured
 * twice and the faster one counts, so one slow moment of the machine does not
 * fail the test, a slow section does. A first round opens every section once
 * (the dev server compiles each page on its first visit).
 */
const AGAINST = process.env.E2E_BUILD === "1" ? "build" : "dev";
const NAV_FIRST = speedLimit(SPEED_BUDGET.navFirstChangeMs, AGAINST);
const NAV_CONTENT = speedLimit(SPEED_BUDGET.navContentMs, AGAINST);
const START = speedLimit(SPEED_BUDGET.appStartMs, AGAINST);
/** A person rests the pointer on a menu item a moment before clicking it. */
const HOVER_MS = 150;

const faster = (a: Timing, b: Timing): Timing => (a.content <= b.content ? a : b);

test("91 · speed: the menu, a deal, a note and the start stay within the budget", async ({
  page,
  context,
  browser,
  accounts,
}) => {
  test.setTimeout(300_000);
  const account = await accounts.create({ label: "speed" });
  await seedData(account);
  await seedSpeedNotes(account);
  await installSpeedProbe(context);
  await signIn(page, account);

  const sections = [...SPEED_SECTIONS.slice(1), SPEED_SECTIONS[0]!];
  for (const section of sections) {
    await menuItem(page, section.path).click();
    await expect(page).toHaveURL(new RegExp(`${section.path}(\\?|$)`));
    await expect(page.locator("[data-route-loading]")).toHaveCount(0);
  }

  const best = new Map<string, Timing>();
  for (let round = 0; round < 2; round += 1) {
    for (const section of sections) {
      const timing = await measureClick(
        page,
        menuItem(page, section.path),
        { ...section.probe, path: section.path },
        { hoverMs: HOVER_MS },
      );
      const before = best.get(section.key);
      best.set(section.key, before ? faster(before, timing) : timing);
    }
  }
  const report = Object.fromEntries(best);
  await test.info().attach("menu", { body: JSON.stringify(report, null, 2) });
  for (const [key, timing] of best) {
    expect.soft(timing.firstChange, `${key}: first change (ms)`).toBeLessThanOrEqual(NAV_FIRST);
    expect.soft(timing.content, `${key}: content (ms)`).toBeLessThanOrEqual(NAV_CONTENT);
  }

  // A deal from the board and a note from the list.
  await menuItem(page, "/app/pipeline").click();
  const card = page.locator('[data-tutorial="deal-card"]').first();
  await expect(card).toBeVisible();
  const deal = await measureClick(page, card, { ready: '[role="dialog"]', scope: '[role="dialog"]' }, { hoverMs: HOVER_MS });
  expect.soft(deal.content, "deal detail (ms)").toBeLessThanOrEqual(NAV_CONTENT);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await menuItem(page, "/app/poznamky").click();
  // The shared seed adds a pinned note of its own; wait for this test's two.
  for (const seeded of SPEED_NOTES) {
    await expect(page.locator('[data-tutorial="note-item"]', { hasText: seeded.title })).toHaveCount(1);
  }
  await expect(page.locator('[data-tutorial="note-item"][aria-current="true"]')).toHaveCount(1);
  const note = await otherNote(page);
  const opened = await measureClick(page, note.item, { ready: ".ProseMirror", text: note.text }, { hoverMs: HOVER_MS });
  expect.soft(opened.content, "note (ms)").toBeLessThanOrEqual(NAV_CONTENT);

  // Opening the app in a new window: nothing cached in the browser yet.
  const state = await context.storageState();
  const starts: number[] = [];
  for (let run = 0; run < 2; run += 1) {
    const fresh = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 1440, height: 900 },
      storageState: state,
      serviceWorkers: "block",
    });
    await installSpeedProbe(fresh);
    const tab = await fresh.newPage();
    starts.push(await measureOpen(tab, "/app", SPEED_SECTIONS[0]!.probe));
    await fresh.close();
  }
  await test.info().attach("start", { body: JSON.stringify({ starts, deal, note: opened }) });
  expect(Math.min(...starts), "app start (ms)").toBeLessThanOrEqual(START);
});

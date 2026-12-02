import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { admin, signIn, type Account } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { exact, text, type Locale } from "./support/i18n";
import {
  auditMobilePage,
  formatFindings,
  MOBILE_HEIGHT,
  MOBILE_WIDTHS,
  type MobileWidth,
} from "./support/mobile-audit";
import { seedBoards, seedData } from "./support/mobile-seed";
import { totp } from "./support/totp";
import { waitForAdmin, waitForApp } from "./support/ui";

/**
 * 31.2: the whole app on a phone. Every section, the dashboard with every
 * widget in every size, the dialogs, the settings, the administration and the
 * public pages, at 360, 390 and 430 px, in Czech and English. On every screen
 * the audit (support/mobile-audit.ts) must find nothing: no text cut off, no
 * horizontal overflow, no clickable element over another or under the bottom
 * bar or Grady, every target at least 44 px.
 *
 *   bun run e2e:mobil                         just this file
 *   MOBILE_SHOTS=docs/mobil/po bun run e2e:mobil   with a screenshot of every screen
 *   MOBILE_REPORT=/tmp/mobil.jsonl …          every finding as a JSON line
 */

test.describe.configure({ mode: "parallel" });
test.setTimeout(900_000);

const SHOTS = process.env.MOBILE_SHOTS;
const REPORT = process.env.MOBILE_REPORT;

type Screen = { name: string; path: string; prepare?: (page: Page) => Promise<void> };

async function phoneContext(browser: Browser, width: MobileWidth, locale: Locale): Promise<BrowserContext> {
  const device = devices["Pixel 7"];
  return browser.newContext({
    ...device,
    viewport: { width, height: MOBILE_HEIGHT },
    locale: locale === "en" ? "en-GB" : "cs-CZ",
    timezoneId: "Europe/Prague",
    reducedMotion: "reduce",
  });
}

function slug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Visits each screen, audits it and keeps a screenshot when asked. Returns every finding. */
async function sweep(
  page: Page,
  screens: readonly Screen[],
  tag: { width: number; locale: Locale; area: string },
  open: (page: Page, path: string) => Promise<void>,
  errors: string[],
): Promise<string[]> {
  const problems: string[] = [];
  for (const screen of screens) {
    const errorsBefore = errors.length;
    await open(page, screen.path);
    // The dev server now and then answers a cold route with a 500 (a stale
    // client manifest); one more try is the page, not a finding.
    if (await page.locator("#__next_error__").count()) {
      await page.waitForTimeout(1500);
      await open(page, screen.path);
      if (!(await page.locator("#__next_error__").count())) errors.splice(errorsBefore);
    }
    if (screen.prepare) await screen.prepare(page);
    // Lazy widgets and images: give the first paint a moment to settle.
    await page.waitForTimeout(400);
    const findings = await auditMobilePage(page);
    const label = `${tag.area}/${screen.name} @${tag.width} ${tag.locale}`;
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({
        path: path.join(SHOTS, `${slug(`${tag.area}-${screen.name}`)}-${tag.width}-${tag.locale}.png`),
        fullPage: true,
      });
    }
    if (REPORT) {
      for (const finding of findings) {
        appendFileSync(REPORT, `${JSON.stringify({ ...tag, screen: screen.name, path: screen.path, ...finding })}\n`);
      }
    }
    if (findings.length) {
      problems.push(`${label}\n${formatFindings(findings)}`);
    }
  }
  return problems;
}

async function openApp(page: Page, target: string) {
  await page.goto(target);
  await waitForApp(page);
}

function appScreens(locale: Locale, ids: Awaited<ReturnType<typeof seedData>>, boards: string[]): Screen[] {
  const L = locale;
  const click = (name: RegExp | string) => async (page: Page) => {
    await page.getByRole("button", { name }).first().click();
    await page.waitForTimeout(300);
  };
  return [
    { name: "dashboard", path: "/app" },
    ...boards.map((id, index) => ({ name: `dashboard-tab-${index + 2}`, path: `/app?board=${id}` })),
    // The last board has room for more widgets, so the gallery opens there.
    { name: "dashboard-editing", path: `/app?board=${boards.at(-1)}`, prepare: click(exact(L, "dashboard.board.edit")) },
    { name: "dashboard-gallery", path: `/app?board=${boards.at(-1)}`, prepare: async (page) => {
        await page.getByTestId("board-edit").click();
        await page.getByTestId("board-add").click();
        await expect(page.getByTestId("widget-gallery")).toBeVisible();
        await page.waitForTimeout(400);
      } },
    { name: "more-sheet", path: "/app", prepare: click(exact(L, "nav.more")) },
    { name: "grady-panel", path: "/app", prepare: async (page) => {
        await page.locator('[data-tour="grady"] button').click();
        await page.waitForTimeout(500);
      } },
    { name: "milestones", path: "/app/milniky" },
    { name: "milestone-detail", path: `/app/milniky/${ids.milestoneId}` },
    { name: "milestone-map", path: `/app/milniky/${ids.milestoneId}?view=map` },
    { name: "new-milestone", path: "/app/milniky?new=milestone" },
    { name: "notes", path: "/app/poznamky" },
    { name: "note-open", path: `/app/poznamky?note=${ids.noteId}` },
    { name: "new-note", path: "/app/poznamky?new=note" },
    { name: "contacts", path: "/app/kontakty" },
    { name: "contact-detail", path: `/app/kontakty/${ids.contactId}` },
    { name: "contact-tables", path: "/app/kontakty/tabulky" },
    { name: "new-contact", path: "/app/kontakty?new=contact" },
    { name: "generate-contacts", path: "/app/kontakty?new=generate" },
    { name: "pipeline", path: "/app/pipeline" },
    { name: "deal-detail", path: `/app/pipeline?deal=${ids.dealId}` },
    { name: "deal-detail-tasks", path: `/app/pipeline?deal=${ids.dealId}&dtab=tasks` },
    { name: "pipeline-tile", path: "/app/pipeline?tile=closeDate" },
    { name: "new-deal", path: "/app/pipeline?new=deal" },
    { name: "tasks", path: "/app/ukoly-crm" },
    { name: "tasks-overdue", path: "/app/ukoly-crm?due=overdue&status=open" },
    { name: "new-task", path: "/app/ukoly-crm?new=task" },
    { name: "cold-calling", path: "/app/cold-calling" },
    { name: "calendar-month", path: "/app/kalendar", prepare: click(exact(L, "calendar.views.month")) },
    { name: "calendar-week", path: "/app/kalendar", prepare: click(exact(L, "calendar.views.week")) },
    { name: "calendar-day", path: "/app/kalendar", prepare: click(exact(L, "calendar.views.day")) },
    { name: "new-event", path: "/app/kalendar?new=event" },
    { name: "scheduler-types", path: "/app/planovac" },
    { name: "scheduler-availability", path: "/app/planovac?tab=availability" },
    { name: "scheduler-bookings", path: "/app/planovac?tab=bookings" },
    { name: "finance-month", path: "/app/finance" },
    { name: "finance-transactions", path: "/app/finance?tab=transactions" },
    { name: "finance-recurring", path: "/app/finance?tab=recurring" },
    { name: "finance-invoices", path: "/app/finance?tab=invoices" },
    { name: "finance-overview", path: "/app/finance?tab=overview" },
    { name: "company-people", path: "/app/firma" },
    { name: "company-groups", path: "/app/firma?tab=groups" },
    { name: "company-rewards", path: "/app/firma?tab=rewards" },
    { name: "company-activity", path: "/app/firma?tab=activity" },
    { name: "company-dashboards", path: "/app/firma?tab=dashboards" },
    { name: "reward-rules", path: "/app/firma/odmeny" },
    { name: "messages", path: "/app/zpravy" },
    { name: "invites", path: "/app/pozvanky" },
    { name: "settings", path: "/app/nastaveni" },
    { name: "settings-account", path: "/app/nastaveni/ucet" },
    { name: "settings-subscription", path: "/app/nastaveni/predplatne" },
    { name: "settings-grady", path: "/app/nastaveni/grady" },
    { name: "settings-appearance", path: "/app/nastaveni/vzhled" },
    { name: "settings-appearance-custom", path: "/app/nastaveni/vzhled/vlastni" },
    { name: "settings-work", path: "/app/nastaveni/prace" },
    { name: "settings-calendar", path: "/app/nastaveni/kalendar" },
    { name: "settings-integrations", path: "/app/nastaveni/integrace" },
    { name: "settings-install", path: "/app/nastaveni/aplikace" },
    { name: "settings-privacy", path: "/app/nastaveni/soukromi" },
  ];
}

const ADMIN_SCREENS: Screen[] = [
  { name: "overview", path: "/admin" },
  { name: "growth", path: "/admin/rust" },
  { name: "activation", path: "/admin/aktivace" },
  { name: "retention", path: "/admin/retence" },
  { name: "users", path: "/admin/uzivatele" },
  { name: "feedback", path: "/admin/zpetna-vazba" },
  { name: "features", path: "/admin/funkce" },
  { name: "game", path: "/admin/hra" },
  { name: "ai", path: "/admin/ai" },
  { name: "ai-models", path: "/admin/modely" },
  { name: "explorer", path: "/admin/pruzkumnik" },
  { name: "costs", path: "/admin/naklady" },
  { name: "health", path: "/admin/zdravi" },
  { name: "errors", path: "/admin/chyby" },
  { name: "error-alerts", path: "/admin/chyby?tab=alerts" },
  { name: "audit", path: "/admin/audit" },
  { name: "plans", path: "/admin/tarify" },
  { name: "promo-codes", path: "/admin/promo-kody" },
  { name: "showcase", path: "/admin/ukazka" },
  { name: "notifications", path: "/admin/upozorneni" },
  { name: "integrations", path: "/admin/integrace" },
  { name: "administrators", path: "/admin/administratori" },
  { name: "help", path: "/admin/napoveda" },
];

function publicScreens(locale: Locale): Screen[] {
  return locale === "en"
    ? [
        { name: "home", path: "/en" },
        { name: "pricing", path: "/en/pricing" },
        { name: "terms", path: "/en/terms" },
        { name: "support", path: "/en/support" },
        { name: "install", path: "/en/install" },
        { name: "login", path: "/en/login" },
        { name: "register", path: "/en/register" },
        { name: "forgot-password", path: "/en/forgot-password" },
      ]
    : [
        { name: "home", path: "/" },
        { name: "pricing", path: "/cenik" },
        { name: "terms", path: "/podminky" },
        { name: "privacy", path: "/soukromi" },
        { name: "support", path: "/podpora" },
        { name: "install", path: "/aplikace" },
        { name: "waitlist", path: "/cekaci-listina" },
        { name: "login", path: "/prihlaseni" },
        { name: "register", path: "/registrace" },
        { name: "forgot-password", path: "/zapomenute-heslo" },
      ];
}

/** The app of an owner with data and every widget, at one width in one language. */
async function auditApp(
  browser: Browser,
  account: Account,
  ids: Awaited<ReturnType<typeof seedData>>,
  boards: string[],
  width: MobileWidth,
) {
  const context = await phoneContext(browser, width, account.locale);
  const errors: string[] = [];
  watchConsole(context, errors);
  const page = await context.newPage();
  await signIn(page, account);
  const problems = await sweep(
    page,
    appScreens(account.locale, ids, boards),
    { width, locale: account.locale, area: "app" },
    openApp,
    errors,
  );
  await context.close();
  return { problems, errors };
}

function report(problems: string[], errors: string[]) {
  if (errors.length) test.info().attach("console-errors", { body: errors.join("\n\n") });
  expect(problems, `phone layout findings:\n\n${problems.join("\n\n")}`).toEqual([]);
  expect(errors, "errors in the browser console").toEqual([]);
}

for (const width of MOBILE_WIDTHS) {
  test(`79 · the app on a ${width} px phone in Czech holds every screen`, async ({ browser, accounts }) => {
    const owner = await accounts.create({ label: `mobile-cs-${width}`, mode: "game" });
    // Three people on the deal: the cards and the deal header draw a group of faces (33.2).
    const colleagues = await Promise.all(
      [1, 2].map((n) => accounts.create({ label: `mobile-cs-${width}-w${n}` })),
    );
    const ids = await seedData(owner, colleagues);
    const boards = await seedBoards(owner);
    const { problems, errors } = await auditApp(browser, owner, ids, boards, width);
    report(problems, errors);
  });
}

// English has the longest words of the bottom bar ("Milestones"), so it runs
// at the narrowest width as well.
for (const width of [360, 390] as const) {
  test(`79 · the app on a ${width} px phone in English holds every screen`, async ({ browser, accounts }) => {
    const owner = await accounts.create({ label: `mobile-en-${width}`, locale: "en", mode: "tool" });
    const ids = await seedData(owner);
    const boards = await seedBoards(owner);
    const { problems, errors } = await auditApp(browser, owner, ids, boards, width);
    report(problems, errors);
  });
}

test("79 · the administration on a 390 px phone holds every screen", async ({ browser, accounts }) => {
  const owner = await accounts.create({ label: "mobile-admin" });
  const { error } = await admin().from("user_roles").insert({ user_id: owner.id, role: "owner" });
  if (error) throw error;
  const L: Locale = "cs";
  const context = await phoneContext(browser, 390, L);
  const errors: string[] = [];
  watchConsole(context, errors);
  const page = await context.newPage();
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await context.addCookies([{ name: "locale", value: L, url: baseURL }]);
  await page.goto("/admin/prihlaseni");
  const loginProblems = await auditMobilePage(page);
  await page.locator("#admin-email").fill(owner.email);
  await page.locator("#admin-password").fill(owner.password);
  await page.getByRole("button", { name: exact(L, "admin.login.submit") }).click();
  await expect(page.getByText(text(L, "admin.login.secretLabel"))).toBeVisible();
  const enrolProblems = await auditMobilePage(page);
  const secret = (await page.locator("code").first().textContent())?.trim() ?? "";
  await page.locator("#admin-code").fill(totp(secret));
  await page.getByRole("button", { name: exact(L, "admin.login.enrollSubmit") }).click();
  await page.getByRole("button", { name: exact(L, "admin.login.backupSkip") }).click();
  await expect(page.getByTestId("admin-dashboard")).toBeVisible();
  await waitForAdmin(page);
  const problems = await sweep(
    page,
    ADMIN_SCREENS,
    { width: 390, locale: L, area: "admin" },
    async (p, target) => {
      await p.goto(target);
      await waitForAdmin(p);
    },
    errors,
  );
  if (loginProblems.length) problems.unshift(`admin/login @390 cs\n${formatFindings(loginProblems)}`);
  if (enrolProblems.length) problems.unshift(`admin/enrol @390 cs\n${formatFindings(enrolProblems)}`);
  await context.close();
  report(problems, errors);
});

for (const locale of ["cs", "en"] as const) {
  test(`79 · the public pages on a 390 px phone in ${locale} hold every screen`, async ({ browser }) => {
    const context = await phoneContext(browser, 390, locale);
    const errors: string[] = [];
    watchConsole(context, errors);
    const page = await context.newPage();
    const problems = await sweep(
      page,
      publicScreens(locale),
      { width: 390, locale, area: "web" },
      async (p, target) => {
        await p.goto(target);
        await p.waitForLoadState("networkidle").catch(() => undefined);
      },
      errors,
    );
    await context.close();
    report(problems, errors);
  });
}

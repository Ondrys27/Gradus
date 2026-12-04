import { signIn } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { seedData } from "./support/mobile-seed";
import { waitForApp } from "./support/ui";

/**
 * Motion (35.2): the start with the mark plays on a cold start and not on a
 * reload within the same half hour; a change of section through the menu
 * leaves the new page whole; the choice Full · Subtle · Off lands on <html>
 * and is kept; the plate never takes a click.
 */
test("92 · motion: the start, a change of section and the choice of level", async ({ page, context, browser, accounts }) => {
  test.setTimeout(240_000);
  const account = await accounts.create({ label: "motion", mode: "game" });
  await seedData(account);

  // Signing in clears the cookie of the start, so the app opens with the mark.
  await signIn(page, account);
  await page.waitForTimeout(1_500);
  // The start writes the cookie that says the app is open; a reload now plays nothing.
  await page.reload();
  await expect(page.locator('[data-testid="app-start"]')).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "full");

  // A fresh window without the cookie: the plate stands in the first HTML and is gone within the budget.
  const state = await context.storageState();
  state.cookies = state.cookies.filter((cookie) => cookie.name !== "gradus_started");
  const fresh = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: state, serviceWorkers: "block" });
  const tab = await fresh.newPage();
  const response = await tab.goto("/app");
  expect(response?.ok()).toBe(true);
  expect(await response?.text()).toContain('data-app-start="rise"');
  await expect(tab.locator('[data-testid="app-start"]')).toHaveCount(0, { timeout: 5_000 });
  await expect(tab.locator("main h1")).toBeVisible();
  await fresh.close();

  // A change of section: the item lights up, the page arrives whole, nothing is left dimmed.
  await page.locator('aside a[href="/app/pipeline"]').click();
  await expect(page).toHaveURL(/\/app\/pipeline/);
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("[data-route-loading]")).toHaveCount(0);
  await expect(page.locator("main[data-navigating]")).toHaveCount(0);
  await expect(page.locator("html[data-vt]")).toHaveCount(0, { timeout: 5_000 });

  // Back plays the other way and lands on the dashboard.
  await page.goBack();
  await expect(page).toHaveURL(/\/app(\/?$|\?)/);
  await expect(page.locator("main h1")).toBeVisible();

  // Settings → Appearance → Motion: Subtle and Off land on <html> and survive a reload.
  await page.goto("/app/nastaveni/vzhled");
  await waitForApp(page);
  const choice = page.locator("#settings-animations");
  await expect(choice).toBeVisible();
  await choice.locator("#settings-motion-reduced").click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");
  await page.reload();
  await waitForApp(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");
  await expect(page.locator("#settings-motion-reduced")).toHaveAttribute("aria-checked", "true");
  await page.locator("#settings-motion-off").click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  // Off: a fresh window plays no start even without the cookie.
  const quiet = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    storageState: { ...(await context.storageState()), cookies: (await context.storageState()).cookies.filter((c) => c.name !== "gradus_started") },
    serviceWorkers: "block",
  });
  const quietTab = await quiet.newPage();
  const quietResponse = await quietTab.goto("/app");
  expect(await quietResponse?.text()).not.toContain("data-app-start=");
  await quiet.close();
  await page.locator("#settings-motion-full").click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "full");
});

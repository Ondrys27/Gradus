import { devices, type BrowserContext, type Page } from "@playwright/test";
import { signIn } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";

/**
 * 32.5 Gradus as an app: the manifest is valid and its files exist, the
 * service worker keeps only the offline page and shows it without a network,
 * and the bar "Add Gradus to your home screen" comes on a phone after three
 * days of use but never in the installed app.
 */

const OFFER_KEY = "gradus.pwa.offer";
/** Three earlier days of use on this phone: today is the fourth. */
const THREE_DAYS = { days: ["2026-01-05", "2026-01-06", "2026-01-07"], offeredOn: null, snoozedUntil: null, never: false, installed: false };

test.describe("the manifest", () => {
  for (const [path, locale] of [
    ["/prihlaseni", "cs"],
    ["/en/login", "en"],
  ] as const) {
    test(`is linked in ${locale}, valid and complete`, async ({ page, request }) => {
      await page.goto(path);
      const href = await page.locator('link[rel="manifest"]').getAttribute("href");
      expect(href).toBe(`/manifest/${locale}.webmanifest`);

      const response = await request.get(href!);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("application/manifest+json");
      const manifest = await response.json();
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
      const purposes = manifest.icons.map((icon: { purpose: string; sizes: string }) => `${icon.purpose} ${icon.sizes}`);
      for (const needed of ["any 192x192", "any 512x512", "maskable 192x192", "maskable 512x512"]) {
        expect(purposes).toContain(needed);
      }
      expect(manifest.shortcuts).toHaveLength(4);

      const files: string[] = [
        ...manifest.icons.map((icon: { src: string }) => icon.src),
        ...manifest.shortcuts.flatMap((shortcut: { icons: { src: string }[] }) => shortcut.icons.map((icon) => icon.src)),
      ];
      for (const file of files) {
        const icon = await request.get(file);
        expect(icon.status(), file).toBe(200);
        expect(icon.headers()["content-type"], file).toContain("image/png");
      }

      // iOS: the home screen icon, standalone and the start screens.
      await expect(page.locator('link[rel="apple-touch-icon"]').first()).toHaveAttribute("href", /apple-icon/);
      await expect(page.locator('meta[name="apple-mobile-web-app-capable"]').first()).toHaveAttribute("content", "yes");
      expect(await page.locator('link[rel="apple-touch-startup-image"]').count()).toBeGreaterThan(20);
      await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute("content", /^#[0-9a-f]{6}$/);
    });
  }
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("shows the offline page with Try again and keeps nothing else", async ({ page, context }) => {
    await page.goto("/prihlaseni");
    await expect(page.locator("#login-email")).toBeVisible();
    // The worker registers once the page is idle and takes over at once.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
    });

    // Its cache holds the offline page and nothing else: no page or data of the app.
    const cached = await page.evaluate(async () => {
      const result: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) result.push(`${name} ${new URL(request.url).pathname}`);
      }
      return result;
    });
    expect(cached).toHaveLength(1);
    expect(cached[0]).toMatch(/^gradus-offline-\S+ \/offline$/);

    // Away from the app first, so nothing of the open page tries the network.
    await page.goto("about:blank");
    await context.setOffline(true);
    await page.goto("/prihlaseni");
    await expect(page.getByRole("heading", { name: "Jsi offline" })).toBeVisible();
    const retry = page.getByRole("button", { name: "Zkusit znovu" });
    await expect(retry).toBeVisible();

    // Try again while still offline: the same page again.
    await retry.click();
    await expect(page.getByRole("heading", { name: "Jsi offline" })).toBeVisible();
    // Back online, the page loads by itself.
    await context.setOffline(false);
    await expect(page.locator("#login-email")).toBeVisible();
  });
});

async function phone(browser: import("@playwright/test").Browser, errors: string[], installed: boolean): Promise<BrowserContext> {
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    reducedMotion: "reduce",
  });
  watchConsole(context, errors);
  await context.addInitScript(
    ({ key, value, installed: asApp }) => {
      try {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // about:blank and other opaque documents have no storage.
      }
      // Started from the home screen: what iOS tells the page of an installed app.
      if (asApp) Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });
    },
    { key: OFFER_KEY, value: THREE_DAYS, installed },
  );
  return context;
}

async function openDashboard(page: Page, account: { email: string; password: string; locale: "cs" | "en" }) {
  await signIn(page, account);
  await expect(page.locator("main")).toBeVisible();
}

test.describe("the offer on a phone", () => {
  test("comes after three days of use, opens the guide and goes with Not now", async ({ browser, accounts, consoleErrors }) => {
    const account = await accounts.create({ label: "pwa-bar" });
    const context = await phone(browser, consoleErrors, false);
    const page = await context.newPage();
    await openDashboard(page, account);

    const bar = page.getByTestId("install-bar");
    await expect(bar).toBeVisible();
    await expect(bar).toContainText("Přidej si Gradus na plochu");

    await bar.getByRole("button", { name: "Jak na to" }).click();
    const guide = page.getByTestId("install-guide");
    await expect(guide).toBeVisible();
    await expect(guide.getByRole("radio", { name: /Android · Chrome/ })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(guide).toBeHidden();

    await bar.getByRole("button", { name: "Teď ne" }).click();
    await expect(bar).toBeHidden();
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), OFFER_KEY);
    expect(stored.snoozedUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await page.reload();
    await expect(page.locator("main")).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page.getByTestId("install-bar")).toHaveCount(0);
    await context.close();
  });

  test("never shows in the installed app", async ({ browser, accounts, consoleErrors }) => {
    const account = await accounts.create({ label: "pwa-installed" });
    const context = await phone(browser, consoleErrors, true);
    const page = await context.newPage();
    await openDashboard(page, account);

    // The app knows it runs installed …
    await expect(page.locator("html")).toHaveAttribute("data-standalone", "");
    // … and offers nothing, though the three days are behind.
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("install-bar")).toHaveCount(0);
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), OFFER_KEY);
    expect(stored.installed).toBe(true);
    await context.close();
  });
});

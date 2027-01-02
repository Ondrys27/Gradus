import { expect, type Page } from "@playwright/test";
import { exact, text, type Locale } from "./i18n";

/**
 * Picks a tutorial on Grady's "How do you want to start?" (after onboarding or
 * on request). After the wizard the window "Connect Gradus with your AI"
 * (38.2) comes first and the choice waits for it; "Not now" lets it through.
 */
export async function chooseTutorial(page: Page, mode: "none" | "quick" | "full") {
  const choice = page.getByTestId("tutorial-choice");
  await passAiConnect(page);
  await expect(choice).toBeVisible({ timeout: 30_000 });
  await choice.locator(`[data-tutorial-choice="${mode}"]`).click();
  await expect(choice).toBeHidden({ timeout: 30_000 });
}

/**
 * Takes the quick look (the former guided tour): picks it, walks every step
 * with Next and closes the last one with Done. Returns the keys of the steps
 * seen, by their titles' order.
 */
export async function finishTour(page: Page, locale: Locale) {
  await chooseTutorial(page, "quick");
  const tour = page.locator("[data-tutorial-overlay] [role=dialog]");
  await expect(tour).toBeVisible({ timeout: 30_000 });
  const next = tour.getByRole("button", { name: exact(locale, "tutorial.next") });
  const done = tour.getByRole("button", { name: exact(locale, "tutorial.done") });
  let steps = 1;
  for (; steps < 30; steps += 1) {
    await expect(next.or(done)).toBeVisible();
    if (await done.isVisible()) break;
    await next.click();
  }
  await done.click();
  await expect(page.locator("[data-tutorial-overlay]")).toHaveCount(0);
  return steps;
}

/** Confirms the full-screen celebration with this title and closes it. */
export async function closeCelebration(page: Page, locale: Locale, title: string | RegExp) {
  const celebration = page.getByRole("dialog", { name: title });
  await expect(celebration).toBeVisible();
  await celebration.getByRole("button", { name: exact(locale, "celebration.continue") }).click();
  await expect(celebration).toBeHidden();
}

export function t(locale: Locale) {
  return (key: string, values?: Record<string, string | number>) => text(locale, key, values);
}

/** Closes every queued celebration (a milestone can be followed by a new level), returns their titles. */
export async function closeAllCelebrations(page: Page, locale: Locale) {
  const titles: string[] = [];
  const continueButton = page
    .getByRole("dialog")
    .getByRole("button", { name: exact(locale, "celebration.continue") });
  // Give a queued one a moment to appear after the previous closes.
  for (let round = 0; round < 5; round += 1) {
    try {
      await continueButton.first().waitFor({ state: "visible", timeout: round === 0 ? 20_000 : 2_500 });
    } catch {
      break;
    }
    const dialog = page
      .getByRole("dialog")
      .filter({ has: page.getByRole("button", { name: exact(locale, "celebration.continue") }) })
      .first();
    const title = (await dialog.getByRole("heading").first().textContent())?.trim() ?? "";
    titles.push(title);
    await continueButton.first().click();
    await expect(page.getByRole("dialog", { name: title, exact: true })).toHaveCount(0);
  }
  return titles;
}

/** The visible main navigation (the sidebar on wide screens, the bottom bar on phones). */
export function mainNav(page: Page, locale: Locale) {
  return page.getByRole("navigation", { name: text(locale, "nav.label") }).filter({ visible: true });
}

/**
 * Small wins (a first badge, a streak) can open a celebration in the middle of
 * a journey. While this is on, any celebration that covers the page is
 * confirmed with Continue so the journey goes on; the titles are collected.
 * Turn it off before asserting a celebration the journey expects.
 */
export async function dismissCelebrationsAutomatically(page: Page, locale: Locale) {
  const seen: string[] = [];
  const continueButton = page
    .getByRole("dialog")
    .getByRole("button", { name: exact(locale, "celebration.continue") });
  await page.addLocatorHandler(continueButton.first(), async (button) => {
    const name = await page
      .getByRole("dialog")
      .filter({ has: page.getByRole("button", { name: exact(locale, "celebration.continue") }) })
      .first()
      .getByRole("heading")
      .first()
      .textContent({ timeout: 1_000 })
      .catch(() => null);
    seen.push(name?.trim() || "?");
    await button.click();
  });
  return {
    seen,
    stop: () => page.removeLocatorHandler(continueButton.first()),
  };
}

/**
 * Waits until React has hydrated the app shell, so a click right after a full
 * page load is not lost on server-rendered markup.
 */
export async function waitForApp(page: Page) {
  await page.waitForFunction((since) => {
    const hydrated = (element: Element | null) =>
      Boolean(element && Object.keys(element).some((key) => key.startsWith("__reactProps$")));
    if (!hydrated(document.querySelector('[data-tour="account"]'))) return false;
    // The page itself streams in under its skeleton (loading.tsx, 35.1) and
    // hydrates after the frame, part by part; a dialog opened before that
    // marks the rest aria-hidden and React reports a hydration mismatch. So
    // every element React drew in <main> has to be live (what an editor or a
    // library draws itself is not React's). Never longer than 10 s.
    const main = document.querySelector("main");
    if (!main || main.querySelector("[data-route-loading]")) return false;
    if (Date.now() - since > 10_000) return true;
    return [...main.querySelectorAll("*")].every(
      (element) => hydrated(element) || element.closest("[contenteditable], svg, canvas") !== null,
    );
  }, Date.now());
}

/**
 * The administration is interactive: its sidebar (a Suspense boundary of its
 * own) has hydrated. A dialog opened before that marks the not yet hydrated
 * sidebar aria-hidden and React reports a hydration mismatch.
 */
export async function waitForAdmin(page: Page) {
  await page.waitForFunction(() => {
    const sidebar = document.querySelector('[data-testid="admin-sidebar"]');
    return Boolean(sidebar && Object.keys(sidebar).some((key) => key.startsWith("__reactProps$")));
  });
}

/** Opens an app page with a full load and waits until it is interactive. */
export async function openApp(page: Page, path: string) {
  await page.goto(path);
  await waitForApp(page);
}

/**
 * Invite dialog (30.2): from who to "What they'll be able to do" — Next, then
 * a role (custom = only their own tasks, as before 30.2). The create button
 * and the rights, manager and groups are on that last step.
 */
export async function toInviteAccess(
  form: ReturnType<Page["getByRole"]>,
  role: "custom" | "sales" | "coldCaller" | "assistant" | "accountant" | "all" = "custom",
) {
  await form.getByTestId("invite-next").click();
  await form.getByTestId(`invite-role-${role}`).click();
  await expect(form.getByTestId("invite-access-step")).toBeVisible();
}

/** Closes "Connect Gradus with your AI" (38.2) with "Not now" when it is on screen or about to be. */
export async function passAiConnect(page: Page) {
  const window = page.getByTestId("ai-connect-window");
  const choice = page.getByTestId("tutorial-choice");
  await expect(window.or(choice)).toBeVisible({ timeout: 30_000 });
  if (await window.isVisible()) {
    await window.getByTestId("ai-connect-later").click();
    await expect(window).toBeHidden();
  }
}

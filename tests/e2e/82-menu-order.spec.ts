import type { Locator, Page } from "@playwright/test";
import { signIn } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { exact, text } from "./support/i18n";
import { mainNav, openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

test.use({ reducedMotion: "reduce" });

/**
 * Moves a row of the editor up by keyboard, as dnd-kit allows: Space picks it
 * up, each ArrowUp passes one neighbour (dnd-kit announces it; the next press
 * waits for that, or the sensor drops the keystroke), Space drops it.
 */
async function dragUp(page: Page, editor: Locator, name: string, over: readonly string[]) {
  const live = page.locator("[id^='DndLiveRegion']").first();
  await editor.getByRole("button", { name: exact(L, "contacts.a11y.drag", { name }) }).focus();
  await page.keyboard.press("Space");
  // Picked up: dnd-kit says so and at once "is over itself".
  await expect(live).toContainText(t("contacts.a11y.over", { name, target: name }));
  for (const target of over) {
    await page.keyboard.press("ArrowUp");
    await expect(live).toContainText(t("contacts.a11y.over", { name, target }));
  }
  await page.keyboard.press("Space");
  await expect(live).toContainText(t("contacts.a11y.dropped", { name, target: over.at(-1)! }));
}

/**
 * 32.2, the menu one's own way: in Settings → Appearance → Menu the person
 * switches to "My own order", drags Pipeline up under the dashboard (by
 * keyboard, as dnd-kit allows), adds a divider and hides Notes. The sidebar
 * follows at once. A fresh browser (another device, a new sign-in) shows the
 * same order; a phone shows the first four in its bar; the hidden section is
 * still found by ⌘K.
 */
test("82 · menu: my own order with a divider, kept across sign-ins, on the phone, hidden still searchable", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  test.setTimeout(150_000);
  const account = await accounts.create({ label: "menu-order", mode: "tool" });
  await signIn(page, account);
  await openApp(page, "/app/nastaveni/vzhled");

  const editor = page.locator("[data-tutorial='settings-menu'] [data-menu-mode]");
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute("data-menu-mode", "groups");

  // One flat list in the person's own order.
  await editor.getByTestId("menu-mode-custom").click();
  await expect(editor).toHaveAttribute("data-menu-mode", "custom");
  const rows = editor.locator("[data-menu-row]");
  await expect(rows.first()).toHaveAttribute("data-menu-row", "dashboard");

  // Pipeline goes right under the dashboard: pick it up, four steps up, drop.
  await dragUp(page, editor, t("nav.pipeline"), [
    t("nav.coldCalling"),
    t("nav.contacts"),
    t("nav.calendar"),
    t("nav.tasks"),
  ]);
  await expect(rows.nth(1)).toHaveAttribute("data-menu-row", "pipeline");

  // A divider of one's own, named at once; Notes hidden with the eye.
  await editor.getByTestId("menu-add-divider").click();
  const dividerInput = editor.locator("[data-menu-divider] input").last();
  await dividerInput.fill("Občas");
  await dividerInput.press("Enter");
  // The divider came last; three steps up it heads the last three sections.
  await dragUp(page, editor, "Občas", [t("nav.messages"), t("nav.workers"), t("nav.finance")]);
  await expect(editor.locator("[data-menu-divider]")).toHaveCount(1);
  await editor.getByTestId("menu-hide-notes").click();

  // The sidebar follows at once: Pipeline second, Notes gone, the divider as a heading.
  const nav = mainNav(page, L);
  const links = nav.getByRole("link");
  await expect(links.nth(0)).toHaveAccessibleName(t("nav.dashboard"));
  await expect(links.nth(1)).toHaveAccessibleName(t("nav.pipeline"));
  await expect(nav.getByRole("link", { name: t("nav.notes") })).toHaveCount(0);
  await expect(nav.locator("[data-nav-group]").last()).toHaveAttribute("aria-label", "Občas");
  // The first four of the list are marked for the phone bar.
  await expect(editor.locator("[data-menu-row][data-in-bar]")).toHaveCount(4);
  await expect(editor.locator("[data-menu-row][data-in-bar]").nth(1)).toHaveAttribute("data-menu-row", "pipeline");

  // Another device: a fresh browser signs in and sees the same order; a phone takes the first four.
  const desktop = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  const phone = await browser.newContext({
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
    viewport: { width: 390, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  watchConsole(desktop, consoleErrors);
  watchConsole(phone, consoleErrors);
  try {
    const other = await desktop.newPage();
    await signIn(other, account);
    const otherLinks = mainNav(other, L).getByRole("link");
    await expect(otherLinks.nth(1)).toHaveAccessibleName(t("nav.pipeline"));
    await expect(mainNav(other, L).getByRole("link", { name: t("nav.notes") })).toHaveCount(0);

    const mobile = await phone.newPage();
    await signIn(mobile, account);
    const bar = mainNav(mobile, L);
    const barLinks = bar.getByRole("link");
    await expect(barLinks).toHaveCount(4);
    await expect(barLinks.nth(0)).toHaveAccessibleName(t("nav.dashboard"));
    await expect(barLinks.nth(1)).toHaveAccessibleName(t("nav.pipeline"));
    await expect(bar.getByRole("button", { name: t("nav.more") })).toBeVisible();

    // The hidden section is still a ⌘K result.
    await mobile.getByRole("button", { name: new RegExp(`^(${t("search.trigger.open")}|${t("search.trigger.label")})$`) }).first().click();
    const palette = mobile.getByRole("dialog", { name: t("search.dialog.title") });
    await expect(palette).toBeVisible();
    await palette.getByRole("combobox", { name: t("search.dialog.title") }).fill(t("nav.notes"));
    await expect(
      palette.getByRole("listbox", { name: t("search.dialog.results") }).getByRole("option", { name: new RegExp(t("nav.notes")) }).first(),
    ).toBeVisible();
  } finally {
    await desktop.close();
    await phone.close();
  }

  // Restore default: groups again, Notes back.
  await editor.getByTestId("menu-reset").click();
  await expect(editor).toHaveAttribute("data-menu-mode", "groups");
  await expect(nav.getByRole("link", { name: t("nav.notes") })).toBeVisible();
});

import type { Page } from "@playwright/test";
import { admin, signIn, type Account } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { exact, text } from "./support/i18n";
import { totp } from "./support/totp";
import { openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

/** The guide's stand-in model (src/features/grady/server/e2e-model.ts), as in e2e 78. */
const E2E_MODEL_HEADER = "x-gradus-e2e-model";
const E2E_GUIDE_HEADER = "x-gradus-e2e-guide";

const ANSWER = {
  kind: "steps",
  answer: "Obchod přidáš v Pipeline tlačítkem Nový obchod.",
  steps: [{ key: "pipeline-new-deal", action: "click", say: "Klikni na Nový obchod." }],
};

test.use({ reducedMotion: "reduce" });

function randomTag() {
  return Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
}

async function scriptGuide(page: Page) {
  await page.route("**/api/grady", async (route) => {
    const request = route.request();
    const body = request.postDataJSON() as { kind?: string } | null;
    if (request.method() !== "POST" || body?.kind !== "guideAnswer") return route.continue();
    await route.continue({
      headers: {
        ...request.headers(),
        [E2E_MODEL_HEADER]: "guide-script",
        [E2E_GUIDE_HEADER]: Buffer.from(JSON.stringify(ANSWER)).toString("base64"),
      },
    });
  });
}

async function signInToAdmin(page: Page, account: Account) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "locale", value: L, url: baseURL }]);
  await page.goto("/admin/prihlaseni");
  await page.locator("#admin-email").fill(account.email);
  await page.locator("#admin-password").fill(account.password);
  await page.getByRole("button", { name: exact(L, "admin.login.submit") }).click();
  await expect(page.getByText(text(L, "admin.login.secretLabel"))).toBeVisible();
  const secret = (await page.locator("code").first().textContent())?.trim() ?? "";
  await page.locator("#admin-code").fill(totp(secret));
  await page.getByRole("button", { name: exact(L, "admin.login.enrollSubmit") }).click();
  await page.getByRole("button", { name: exact(L, "admin.login.backupSkip") }).click();
  await expect(page.getByRole("link", { name: exact(L, "admin.shell.nav.questions") }).first()).toBeVisible();
}

/**
 * 32.3: a question to Grady's guide → kept in "What people ask" without the
 * account (with its answer, the thumb counted) → a full administrator
 * publishes it → it is in the help on the website (/napoveda, searchable,
 * with FAQ structured data) and under the question field of the "?" in the
 * app ("People often ask"). Nothing is published on its own.
 */
test("85 · a guide question → kept → published by an administrator → /napoveda", async ({
  page,
  browser,
  accounts,
}) => {
  test.setTimeout(150_000);
  const tag = randomTag();
  const question = `Jak přidám obchod ${tag}?`;
  const user = await accounts.create({ label: "faq-user" });
  const reviewer = await accounts.create({ label: "faq-admin" });
  const role = await admin().from("user_roles").insert({ user_id: reviewer.id, role: "admin", level: "full" });
  if (role.error) throw role.error;
  const db = admin();
  const entry = async () => {
    const { data } = await db
      .from("guide_faq")
      .select("id, question, published, helpful, asked, internal_only")
      .eq("section", "pipeline")
      .ilike("question", `%${tag}%`)
      .maybeSingle();
    return data;
  };
  const adminPage = await (await browser.newContext()).newPage();

  try {
    // The question, answered on the screen, with a thumb up.
    await signIn(page, user);
    await scriptGuide(page);
    await openApp(page, "/app/pipeline");
    await page.getByTestId("guide-button").first().click();
    const menu = page.getByTestId("guide-menu");
    await menu.getByTestId("guide-question").fill(question);
    await menu.getByTestId("guide-ask").click();
    const card = page.getByTestId("guide-answer");
    await expect(card).toContainText(ANSWER.answer);
    await card.getByTestId("guide-rate-up").click();
    await expect(card.getByTestId("guide-rated")).toBeVisible();

    // Kept without the account, with the answer and the thumb.
    await expect.poll(async () => (await entry())?.helpful ?? 0, { timeout: 20_000 }).toBe(1);
    const kept = (await entry())!;
    expect(kept).toMatchObject({ question, published: false, asked: 1, internal_only: true });
    const { data: asked } = await db.from("guide_questions").select("*").eq("faq_id", kept.id);
    expect(asked).toHaveLength(1);
    expect(Object.keys(asked![0]!)).not.toContain("user_id");

    // Not published yet: nothing on the website.
    await page.goto("/napoveda");
    await expect(page.getByRole("heading", { level: 1, name: t("marketing.help.title") })).toBeVisible();
    await expect(page.getByText(question)).toHaveCount(0);

    // A full administrator publishes it.
    await signInToAdmin(adminPage, reviewer);
    await adminPage.goto("/admin/otazky?internal=1&section=pipeline");
    const row = adminPage.locator(`[data-testid="guide-faq-row"][data-faq-id="${kept.id}"]`);
    await expect(row).toContainText(question);
    await row.locator("button[aria-expanded]").click();
    const detail = row.getByTestId("guide-faq-detail");
    await expect(detail.getByTestId("guide-faq-answer")).toHaveValue(ANSWER.answer);
    await detail.getByTestId("guide-faq-publish").click();
    await expect.poll(async () => (await entry())?.published, { timeout: 20_000 }).toBe(true);

    // On the website: under its section, found by the search, in the structured data.
    await page.goto("/napoveda");
    const published = page.getByTestId("help-question").filter({ hasText: question });
    await expect(published).toBeVisible({ timeout: 30_000 });
    await published.locator("summary").click();
    await expect(published).toContainText(ANSWER.answer);
    await expect(published).toContainText("Klikni na Nový obchod.");
    await page.getByTestId("help-search").fill(tag);
    await expect(page.getByTestId("help-question")).toHaveCount(1);
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(jsonLd.join(" ")).toContain('"FAQPage"');
    expect(jsonLd.join(" ")).toContain(tag);

    // In the app under the question field.
    await openApp(page, "/app/pipeline");
    await page.getByTestId("guide-button").first().click();
    const faq = page.getByTestId("guide-faq");
    await expect(faq).toContainText(question);
    await faq.getByTestId("guide-faq-item").filter({ hasText: question }).click();
    await expect(page.getByTestId("guide-answer")).toContainText(ANSWER.answer);
  } finally {
    await adminPage.context().close();
    // Never leave a test question published.
    await db.from("guide_faq").delete().ilike("question", `%${tag}%`);
  }
});

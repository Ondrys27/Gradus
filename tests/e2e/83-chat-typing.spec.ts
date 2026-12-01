import { admin, signIn, skipCompanyTutorial } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { text } from "./support/i18n";
import { openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

test.use({ reducedMotion: "reduce" });

/**
 * 32.3 in two browsers, the owner and a worker: what the owner types shows
 * to the worker as "píše…" in the list of conversations and above the
 * composer of the open one, and goes once the message is sent. A worker who
 * hides their online status sends no typing.
 */
test("83 · typing: shown in the list and the conversation, gone after sending, never from a hidden status", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  test.setTimeout(120_000);
  const owner = await accounts.create({ label: "typing-owner" });
  const person = await accounts.create({ label: "typing-worker" });
  const db = admin();
  const { data: worker, error } = await db
    .from("workers")
    .insert({ owner_id: owner.id, user_id: person.id, name: "E2E Píšící", email: person.email, status: "active" })
    .select("id")
    .single();
  if (error) throw error;
  await skipCompanyTutorial(person.id, owner.id);

  // The owner starts the direct conversation.
  await signIn(page, owner);
  await openApp(page, `/app/zpravy?to=${worker.id}`);
  await page.getByTestId("chat-input").click();
  await page.keyboard.type("Ahoj");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?&]c=/);
  const channelId = new URL(page.url()).searchParams.get("c")!;

  const workerContext = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  watchConsole(workerContext, consoleErrors);
  const workerPage = await workerContext.newPage();
  try {
    await signIn(workerPage, person);
    await openApp(workerPage, "/app/zpravy");
    const row = workerPage.locator(`[data-testid="chat-channel"][data-channel-id="${channelId}"]`);
    await expect(row).toBeVisible();

    // The owner types without sending: the worker sees it in the list.
    await page.getByTestId("chat-input").click();
    await page.keyboard.type("Pišu ti dlouhou zprávu");
    await expect(row.getByTestId("chat-channel-typing")).toHaveText(t("messages.typing.alone"), {
      timeout: 20_000,
    });

    // In the open conversation above the composer, with the owner's name.
    await row.click();
    await page.keyboard.type(" a ještě");
    const typing = workerPage.getByTestId("chat-typing");
    await expect(typing).toHaveText(t("messages.typing.one", { name: "E2E typing-owner" }), { timeout: 20_000 });

    // Sent: gone at once, the message is there.
    await page.keyboard.press("Enter");
    await expect(typing).toHaveCount(0, { timeout: 10_000 });
    await expect(workerPage.getByTestId("chat-message").last()).toContainText("Pišu ti dlouhou zprávu a ještě");

    // Without a further word it disappears on its own after four seconds.
    await page.keyboard.type("x");
    await expect(typing).toBeVisible({ timeout: 20_000 });
    await expect(typing).toHaveCount(0, { timeout: 10_000 });

    // The worker hides their online status: their typing never reaches the owner.
    await db.from("user_settings").update({ show_online: false }).eq("user_id", person.id);
    await workerPage.reload();
    await workerPage.getByTestId("chat-input").click();
    await workerPage.keyboard.type("Tohle nikdo nevidí");
    await page.waitForTimeout(4_000);
    await expect(page.getByTestId("chat-typing")).toHaveCount(0);
  } finally {
    await workerContext.close();
  }
});

import { asUser, e2eEmail, e2ePassword, seedContacts, signIn } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { exact, text } from "./support/i18n";
import { finishTour, mainNav, openApp, waitForApp, toInviteAccess } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

test("9 · a worker joins through the invite: with Contacts switched on has all of it, never finance", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  const owner = await accounts.create({ label: "owner" });
  await seedContacts(owner, [{ company_name: "E2E Klient majitele" }]);
  await asUser(owner, async (client) => {
    const { error } = await client.from("transactions").insert({
      user_id: owner.id,
      type: "income",
      amount: 4321,
      occurred_on: new Date().toISOString().slice(0, 10),
      description: "E2E Tajný příjem",
    });
    if (error) throw error;
  });
  await signIn(page, owner);

  // The owner invites the worker with the contacts right only.
  const workerEmail = e2eEmail("worker");
  accounts.register(workerEmail);
  // The old address of the section still leads to Company.
  await openApp(page, "/app/pracovnici");
  await expect(page).toHaveURL(/\/app\/firma$/);
  await page
    .getByRole("button", { name: exact(L, "workers.add") })
    .first()
    .click();
  const form = page.getByRole("dialog", { name: t("workers.form.newTitle") });
  await form.locator('[data-tutorial="worker-invite-new"]').click();
  await form.locator("#worker-name").fill("E2E Pracovník");
  await form.locator("#worker-email").fill(workerEmail);
  await toInviteAccess(form);
  const contactsName = t("nav.contacts");
  const financeName = t("nav.finance");
  // One click on the section is all of it (32.1): sees it and may do everything there.
  const contactsRow = form.locator('[data-rights-section="contacts"]');
  await contactsRow.getByRole("radio", { name: exact(L, "workers.permissions.mode.all") }).click();
  await expect(contactsRow).toHaveAttribute("data-rights-mode", "all");
  await expect(form.locator('[data-rights-section="finance"]')).toHaveAttribute(
    "data-rights-mode",
    "off",
  );
  await expect(form.getByTestId("rights-overview")).toContainText(contactsName);
  await expect(form.getByTestId("rights-overview")).toContainText(financeName);
  await form.getByRole("button", { name: exact(L, "workers.form.create") }).click();
  const ready = page.getByRole("dialog", { name: t("workers.form.inviteReady") });
  const code = await ready
    .getByRole("textbox", { name: t("workers.invite.code"), exact: true })
    .inputValue();
  expect(code).toBeTruthy();
  await ready.getByRole("button", { name: exact(L, "workers.form.done") }).click();

  // The worker registers from the link in a browser of their own.
  const workerContext = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  watchConsole(workerContext, consoleErrors);
  try {
    const worker = await workerContext.newPage();
    await worker.goto(`/registrace?invite=${encodeURIComponent(code)}`);
    await expect(worker.locator("#register-invite")).toHaveValue(code);
    await expect(worker.locator("#register-email")).toHaveValue(workerEmail);
    await worker.locator("#register-password").fill(e2ePassword());
    await worker.getByTestId("register-terms").click();
    await worker.locator("form button[type=submit]").click();
    await expect(worker).toHaveURL(/\/app$/, { timeout: 60_000 });
    await waitForApp(worker);
    await finishTour(worker, L);

    const nav = mainNav(worker, L);
    await expect(nav.getByRole("link", { name: contactsName })).toBeVisible();
    await expect(nav.getByRole("link", { name: financeName })).toHaveCount(0);

    // Company shows the worker their own branch, read only: no invite, no tabs, no worker pages.
    await expect(nav.getByRole("link", { name: t("nav.workers") })).toBeVisible();
    await openApp(worker, "/app/firma");
    const ownRow = worker.locator("[data-company-row][data-depth='0']");
    await expect(ownRow).toContainText("E2E Pracovník");
    await expect(ownRow).toContainText(t("workers.company.you"));
    await expect(worker.locator("[data-company-row]")).toHaveCount(1);
    await expect(worker.getByRole("button", { name: exact(L, "workers.add") })).toHaveCount(0);
    await expect(worker.getByRole("tab", { name: t("workers.company.tabs.groups") })).toHaveCount(
      0,
    );
    // The old reward system page leads to Company; without "company: rewards" there is no Rewards tab (28.2).
    await worker.goto("/app/firma/odmeny");
    await expect(worker).toHaveURL(/\/app(\/firma(\?tab=rewards)?)?$/);
    await expect(worker.getByRole("tab", { name: t("workers.company.tabs.rewards") })).toHaveCount(0);

    await openApp(worker, "/app/kontakty");
    await expect(worker.locator("main").getByText("E2E Klient majitele").first()).toBeVisible();
    // The whole section: a new contact too.
    await expect(
      worker.getByRole("button", { name: exact(L, "contacts.actions.newContact") }),
    ).toBeVisible();

    // Finance by its address: why it is closed and a way to ask, nothing of the owner's money.
    await worker.goto("/app/finance");
    await expect(worker.getByTestId("no-access")).toBeVisible();
    await expect(worker.getByText("E2E Tajný příjem")).toHaveCount(0);
  } finally {
    await workerContext.close();
  }
});

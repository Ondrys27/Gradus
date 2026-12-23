import { admin, seedContacts, signIn, skipCompanyTutorial } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { openApp } from "./support/ui";

test.use({ reducedMotion: "reduce" });

/**
 * 36.1: the owner picks two contacts in the table and gives them to a worker
 * who sees only their own contacts; the worker then sees exactly those two
 * (the database decides), and one notification for the batch.
 */
test("93 · contacts: assign rows to a worker who sees only their own", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  const owner = await accounts.create({ label: "owners-owner" });
  const person = await accounts.create({ label: "owners-worker" });
  const db = admin();
  const { data: worker, error } = await db
    .from("workers")
    .insert({ owner_id: owner.id, user_id: person.id, name: "E2E Volačka", email: person.email, status: "active" })
    .select("id")
    .single();
  if (error) throw error;
  await skipCompanyTutorial(person.id, owner.id);
  const grants = [
    ["contacts", "view"],
    ["contacts", "update"],
    ["cold_calling", "view"],
    ["cold_calling", "call"],
  ].map(([section, action]) => ({ owner_id: owner.id, worker_id: worker.id, section, action, allowed: true }));
  const { error: grantError } = await db.from("worker_permission_grants").upsert(grants, {
    onConflict: "worker_id,section,action",
  });
  if (grantError) throw grantError;
  const { error: scopeError } = await db
    .from("worker_data_scopes")
    .upsert({ worker_id: worker.id, owner_id: owner.id, contacts_own: true }, { onConflict: "worker_id" });
  if (scopeError) throw scopeError;
  await seedContacts(owner, [
    { company_name: "E2E Vlastník Alfa" },
    { company_name: "E2E Vlastník Beta" },
    { company_name: "E2E Vlastník Gama" },
    { company_name: "E2E Vlastník Delta" },
  ]);

  // The owner picks two rows (the second with Shift) and gives them to the worker.
  await signIn(page, owner);
  await openApp(page, "/app/kontakty");
  const boxes = page.getByTestId("contact-select");
  await expect(boxes.first()).toBeVisible();
  await boxes.nth(0).click();
  await boxes.nth(1).click({ modifiers: ["Shift"] });
  const bar = page.getByTestId("contact-selection-bar");
  await expect(bar).toBeVisible();
  await bar.getByTestId("contact-assign-open").click();
  await page.getByTestId("assign-people").getByRole("checkbox", { name: "E2E Volačka" }).click();
  await page.getByTestId("assign-confirm").click();
  await expect(bar.getByRole("status")).toBeVisible();

  await expect
    .poll(async () => {
      const { count } = await db
        .from("contact_assignees")
        .select("contact_id", { count: "exact", head: true })
        .eq("assignee_id", person.id);
      return count;
    })
    .toBe(2);
  const { data: notes } = await db
    .from("account_notifications")
    .select("item_count")
    .eq("user_id", person.id)
    .eq("kind", "contacts_assigned");
  expect(notes).toEqual([{ item_count: 2 }]);

  // The worker sees just their two.
  const workerContext = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  watchConsole(workerContext, consoleErrors);
  try {
    const workerPage = await workerContext.newPage();
    await signIn(workerPage, person);
    await openApp(workerPage, "/app/kontakty");
    await expect(workerPage.getByText(/E2E Vlastník/).first()).toBeVisible();
    await expect(workerPage.locator('[data-tutorial="contact-row"]:visible')).toHaveCount(2);
    // Nothing to give away: only the owner assigns.
    await expect(workerPage.getByTestId("contact-select")).toHaveCount(0);
  } finally {
    await workerContext.close();
  }

  // "Which contacts they see" is in the worker's rights.
  await openApp(page, `/app/firma?worker=${worker.id}&wtab=rights`);
  const contacts = page.getByTestId("worker-dashboard").locator('[data-rights-section="contacts"]');
  await expect(contacts).toHaveAttribute("data-rights-mode", "selected");
  // Leave the app before the accounts are removed: the page's first presence
  // touch lands after mount, and against an already deleted account it is a
  // foreign-key 409 in the console.
  await page.goto("about:blank");
});

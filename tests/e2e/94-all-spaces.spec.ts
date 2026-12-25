import { admin, seedContacts, signIn, skipCompanyTutorial, userClient } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { text } from "./support/i18n";
import { openApp, waitForApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

/**
 * 36.6: "All companies". A person with an own company who works in another
 * one turns it on in the switcher → the dashboard and Tasks show their own
 * tasks of both companies with the company's label, never a task given to
 * someone else, never an event of a section they have no right to → the
 * filter hides a company → a section of one company asks which → a task
 * opens in its company, which ends the view.
 */
test("94 · All companies: tasks of every company, each with its rights; other sections ask; a click switches", async ({
  page,
  accounts,
}) => {
  const boss = await accounts.create({ label: "all-boss" });
  const person = await accounts.create({ label: "all-person" });
  const db = admin();

  const named = await db.from("profiles").update({ company_name: "E2E Firma B" }).eq("id", boss.id);
  if (named.error) throw named.error;
  const { data: worker, error: workerError } = await db
    .from("workers")
    .insert({ owner_id: boss.id, user_id: person.id, name: "E2E Osoba", status: "active" })
    .select("id")
    .single();
  if (workerError) throw workerError;
  // Tasks only: no calendar right in the company.
  const granted = await db.from("worker_permission_grants").insert({
    owner_id: boss.id,
    worker_id: worker.id,
    section: "contacts",
    action: "view",
    allowed: true,
  });
  if (granted.error) throw granted.error;
  await skipCompanyTutorial(person.id, boss.id);

  const [bossContact] = await seedContacts(boss, [{ company_name: "E2E Klient B" }]);
  const [ownContact] = await seedContacts(person, [{ company_name: "E2E Vlastní klient" }]);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString();
  const soon = new Date(Date.now() + 3_600_000);

  const bossClient = await userClient(boss.email, boss.password);
  const bossRows = await Promise.all([
    bossClient.from("crm_tasks").insert([
      { user_id: boss.id, title: "E2E Úkol firmy B", due_at: yesterday, contact_id: bossContact.id, assignee_id: person.id },
      { user_id: boss.id, title: "E2E Úkol šéfa", due_at: yesterday, contact_id: bossContact.id, assignee_id: boss.id },
    ]),
    bossClient.from("calendar_events").insert({
      user_id: boss.id,
      title: "E2E Schůzka šéfa",
      starts_at: soon.toISOString(),
      ends_at: new Date(soon.getTime() + 1_800_000).toISOString(),
    }),
  ]);
  for (const result of bossRows) if (result.error) throw result.error;
  await bossClient.auth.signOut();

  const ownClient = await userClient(person.email, person.password);
  const ownRows = await Promise.all([
    ownClient.from("crm_tasks").insert({
      user_id: person.id,
      title: "E2E Vlastní úkol",
      due_at: yesterday,
      contact_id: ownContact.id,
      assignee_id: person.id,
    }),
    ownClient.from("calendar_events").insert({
      user_id: person.id,
      title: "E2E Vlastní schůzka",
      starts_at: soon.toISOString(),
      ends_at: new Date(soon.getTime() + 1_800_000).toISOString(),
    }),
  ]);
  for (const result of ownRows) if (result.error) throw result.error;
  await ownClient.auth.signOut();

  await signIn(page, person);
  const current = page.getByTestId("space-current");
  const main = page.locator("main");

  // Turned on in the switcher, on the dashboard.
  await openApp(page, "/app");
  await page.getByTestId("space-switcher").click();
  await page.getByTestId("space-option-all").click();
  await waitForApp(page);
  await expect(current).toHaveText(t("spaces.all.label"));
  const home = page.getByTestId("all-spaces-home");
  await expect(home).toBeVisible();
  await expect(home.getByText("E2E Úkol firmy B")).toBeVisible();
  await expect(home.getByText("E2E Vlastní úkol")).toBeVisible();
  await expect(home.getByText("E2E Vlastní schůzka")).toBeVisible();
  // Given to someone else, or in a section without the right: never shown.
  await expect(main.getByText("E2E Úkol šéfa")).toHaveCount(0);
  await expect(main.getByText("E2E Schůzka šéfa")).toHaveCount(0);
  // Each row with its company.
  await expect(
    home.getByTestId("all-spaces-task").filter({ hasText: "E2E Úkol firmy B" }).getByTestId("space-chip"),
  ).toHaveText("E2E Firma B");

  // The filter "Companies": only the own one.
  await page.getByTestId("space-filter").click();
  await page.getByTestId("space-filter-option").filter({ hasText: "E2E Firma B" }).click();
  await page.keyboard.press("Escape");
  await expect(home.getByText("E2E Úkol firmy B")).toHaveCount(0);
  await expect(home.getByText("E2E Vlastní úkol")).toBeVisible();
  await page.getByTestId("space-filter").click();
  await page.getByTestId("space-filter-option").filter({ hasText: "E2E Firma B" }).click();
  await page.keyboard.press("Escape");
  await expect(home.getByText("E2E Úkol firmy B")).toBeVisible();

  // A section of one company asks which; nothing of either company's contacts is shown.
  await openApp(page, "/app/kontakty");
  await expect(page.getByTestId("all-spaces-picker")).toBeVisible();
  await expect(main.getByText("E2E Klient B")).toHaveCount(0);
  await expect(main.getByText("E2E Vlastní klient")).toHaveCount(0);

  // Tasks of both companies; a click switches into the task's company and opens it there.
  await openApp(page, "/app/ukoly-crm");
  const tasks = page.getByTestId("all-spaces-tasks");
  await expect(tasks.getByText("E2E Vlastní úkol")).toBeVisible();
  await tasks.getByTestId("all-spaces-task").filter({ hasText: "E2E Úkol firmy B" }).click();
  await expect(page).toHaveURL(/\/app\/ukoly-crm/);
  await waitForApp(page);
  await expect(current).toHaveText("E2E Firma B");
  await expect(page.getByTestId("all-spaces-tasks")).toHaveCount(0);
});

import type { Page } from "@playwright/test";
import { admin, seedContacts, signIn, skipCompanyTutorial, userClient } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { exact, text } from "./support/i18n";
import { mainNav, openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

/** Same as src/features/grady/server/e2e-model.ts (the tools stand-in). */
const E2E_MODEL_HEADER = "x-gradus-e2e-model";
const E2E_TOOLS_HEADER = "x-gradus-e2e-tools";

test.use({ reducedMotion: "reduce" });

/** Every chat message of this page plays `script` instead of the model. */
async function scriptTools(page: Page, script: { name: string; input: Record<string, unknown> }[]) {
  await page.unroute("**/api/grady");
  await page.route("**/api/grady", async (route) => {
    const request = route.request();
    const body = request.postDataJSON() as { kind?: string } | null;
    if (request.method() !== "POST" || body?.kind) return route.continue();
    await route.continue({
      headers: {
        ...request.headers(),
        [E2E_MODEL_HEADER]: "tool-script",
        [E2E_TOOLS_HEADER]: Buffer.from(JSON.stringify(script)).toString("base64"),
      },
    });
  });
}

async function addWorker(ownerId: string, person: { id: string; email: string }, name: string) {
  const { data, error } = await admin()
    .from("workers")
    .insert({ owner_id: ownerId, user_id: person.id, name, email: person.email, status: "active" })
    .select("id")
    .single();
  if (error) throw error;
  await skipCompanyTutorial(person.id, ownerId);
  return data.id as string;
}

async function allowedRights(workerId: string, section: string) {
  const { data } = await admin()
    .from("worker_permission_grants")
    .select("action")
    .eq("worker_id", workerId)
    .eq("section", section)
    .eq("allowed", true);
  return (data ?? []).map((row) => row.action).sort();
}

/**
 * 32.1: switching a section on is all of it — the worker sees Milestones at
 * once and may change them; "View as" shows the same menu read only; a
 * worker on a section they do not have asks for it and the owner allows it
 * with one click from the bell.
 */
test("81 · rights: one click opens a whole section, View as matches, asking for access", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  const owner = await accounts.create({ label: "access-owner" });
  const person = await accounts.create({ label: "access-worker" });
  const db = admin();
  const { error: milestoneError } = await db
    .from("milestones")
    .insert({ user_id: owner.id, title: "E2E Milník firmy", category: "work", position: 0 });
  if (milestoneError) throw milestoneError;
  const workerId = await addWorker(owner.id, person, "E2E Honza Novák");

  // The owner switches Milestones on with one click.
  await signIn(page, owner);
  await openApp(page, `/app/firma?worker=${workerId}&wtab=rights`);
  const dashboard = page.getByTestId("worker-dashboard");
  const milestones = dashboard.locator('[data-rights-section="milestones"]');
  await milestones.getByRole("radio", { name: exact(L, "workers.permissions.mode.all") }).click();
  await expect(milestones).toHaveAttribute("data-rights-mode", "all");
  await expect.poll(() => allowedRights(workerId, "milestones")).toEqual(["update", "view"]);
  await expect(dashboard.getByTestId("rights-overview")).toContainText(t("nav.milestones"));

  // The worker sees Milestones at once and may add one.
  const workerContext = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  watchConsole(workerContext, consoleErrors);
  try {
    const workerPage = await workerContext.newPage();
    await signIn(workerPage, person);
    await expect(
      mainNav(workerPage, L).getByRole("link", { name: t("nav.milestones") }),
    ).toBeVisible();
    await openApp(workerPage, "/app/milniky");
    await expect(workerPage.getByText("E2E Milník firmy").first()).toBeVisible();
    await expect(workerPage.locator('[data-tutorial="milestone-new"]').first()).toBeVisible();

    // Finance by its address: why it is closed, and a request to the owner.
    await workerPage.goto("/app/finance");
    const closed = workerPage.getByTestId("no-access");
    await expect(closed).toBeVisible();
    await closed.getByTestId("no-access-ask").click();
    await expect(closed.getByTestId("no-access-ask")).toHaveCount(0);
    await expect(closed).toContainText(t("workers.accessRequest.sent", { owner: "X" }).split(".")[0]!);

    // "View as Honza" shows the worker's menu: Milestones yes, Finance no, nothing to change.
    await openApp(page, `/app/firma?worker=${workerId}&wtab=rights`);
    await page.getByTestId("rights-preview").click();
    await expect(page.getByTestId("preview-bar")).toBeVisible();
    const previewNav = mainNav(page, L);
    await expect(previewNav.getByRole("link", { name: t("nav.milestones") })).toBeVisible();
    await expect(previewNav.getByRole("link", { name: t("nav.finance") })).toHaveCount(0);
    await openApp(page, "/app/milniky");
    await expect(page.getByText("E2E Milník firmy").first()).toBeVisible();
    // Read only: no new milestone, whatever the worker may do.
    await expect(page.locator('[data-tutorial="milestone-new"]')).toHaveCount(0);
    await page.goto("/app/finance");
    await expect(page.getByTestId("no-access")).toBeVisible();
    await expect(page.getByTestId("no-access-ask")).toBeDisabled();
    await page.getByTestId("preview-end").click();
    await expect(page.getByTestId("preview-bar")).toHaveCount(0);

    // The owner allows Finance from the bell with one click; the worker hears it.
    await openApp(page, "/app");
    await page.getByTestId("inbox-bell").click();
    await page.locator('[data-testid="inbox-notification"][data-kind="access_requested"]').first().click();
    await page.getByTestId("access-request-allow").click();
    await expect.poll(() => allowedRights(workerId, "finance")).toEqual(["summaries", "view", "write"]);
    await openApp(workerPage, "/app");
    await expect(
      mainNav(workerPage, L).getByRole("link", { name: t("nav.finance") }),
    ).toBeVisible({ timeout: 40_000 });
  } finally {
    await workerContext.close();
  }
});

/**
 * 32.1: the Cold caller template sees only Unreached, No answer and Follow
 * up — in the app, through the API, in search and through Grady.
 */
test("81 · cold caller sees only the allowed tables, also through the API, search and Grady", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  const owner = await accounts.create({ label: "caller-owner" });
  const person = await accounts.create({ label: "caller-worker" });
  const db = admin();
  await seedContacts(owner, [
    { company_name: "E2E Rozsah Neosloven" },
    { company_name: "E2E Rozsah Neuspech" },
  ]);
  const { data: contacts } = await db
    .from("contacts")
    .select("id, company_name")
    .eq("user_id", owner.id)
    .like("company_name", "E2E Rozsah %");
  const seen = contacts!.find((row) => row.company_name === "E2E Rozsah Neosloven")!;
  const hidden = contacts!.find((row) => row.company_name === "E2E Rozsah Neuspech")!;
  const { data: failed } = await db
    .from("contact_tables")
    .select("id")
    .eq("user_id", owner.id)
    .eq("system_key", "failed")
    .single();
  const { error: moveError } = await db
    .from("contact_table_entries")
    .update({ table_id: failed!.id })
    .eq("contact_id", hidden.id);
  if (moveError) throw moveError;
  const workerId = await addWorker(owner.id, person, "E2E Volající");

  // The owner applies the Cold caller template.
  await signIn(page, owner);
  await openApp(page, `/app/firma?worker=${workerId}&wtab=rights`);
  const dashboard = page.getByTestId("worker-dashboard");
  await dashboard.getByTestId("rights-templates-open").click();
  await dashboard.getByTestId("rights-template-coldCaller").click();
  await expect
    .poll(async () => {
      const { data } = await db
        .from("worker_data_scopes")
        .select("contact_tables, move_tables")
        .eq("worker_id", workerId)
        .maybeSingle();
      return { tables: data?.contact_tables?.length ?? 0, moves: data?.move_tables ?? "all" };
    })
    .toEqual({ tables: 3, moves: "all" });

  // Through the API (the worker's own key and session) and search: only the allowed table.
  const api = await userClient(person.email, person.password);
  try {
    const { data: rows } = await api
      .from("contacts")
      .select("id")
      .eq("user_id", owner.id)
      .in("id", [seen.id, hidden.id]);
    expect((rows ?? []).map((row) => row.id)).toEqual([seen.id]);
    const { data: found } = await api.rpc("global_search", { _query: "E2E Rozsah" });
    const ids = (found ?? []).filter((row) => row.kind === "contact").map((row) => row.id);
    expect(ids).toContain(seen.id);
    expect(ids).not.toContain(hidden.id);
  } finally {
    await api.auth.signOut();
  }

  const workerContext = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  watchConsole(workerContext, consoleErrors);
  try {
    const workerPage = await workerContext.newPage();
    await signIn(workerPage, person);
    await openApp(workerPage, "/app/cold-calling");
    await expect(workerPage.getByText("E2E Rozsah Neosloven").first()).toBeVisible();
    await expect(workerPage.getByText("E2E Rozsah Neuspech")).toHaveCount(0);

    // Grady reads with the worker's rights: the hidden contact does not exist for him.
    await scriptTools(workerPage, [
      { name: "get_record", input: { kind: "contact", id: seen.id } },
      { name: "get_record", input: { kind: "contact", id: hidden.id } },
    ]);
    const panel = workerPage.getByRole("dialog", { name: t("grady.title") });
    await workerPage.getByRole("button", { name: exact(L, "grady.open") }).click();
    await panel.getByRole("textbox", { name: t("grady.inputLabel") }).fill("Co víš o těch firmách?");
    await panel.getByRole("button", { name: exact(L, "grady.send") }).click();
    await expect(panel.getByText(/E2E tools: \?, notFound/)).toBeVisible({ timeout: 30_000 });
  } finally {
    await workerContext.close();
  }
});

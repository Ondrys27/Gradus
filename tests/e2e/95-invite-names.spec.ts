import { admin, signIn } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { exact, text } from "./support/i18n";
import { openApp, toInviteAccess } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

test.use({ reducedMotion: "reduce" });

/**
 * 37.4: an owner without a display name or a company is not "Somebody" to the
 * invitee: the invite says @username. The owner sees how long the waiting
 * invite is valid.
 */
test("95 · the invite names the owner by @username; the owner sees the invite's expiry", async ({
  page,
  accounts,
}) => {
  const boss = await accounts.create({ label: "name-boss" });
  const person = await accounts.create({ label: "name-person" });
  const db = admin();
  const handle = `e2e_${Date.now().toString(36)}`.slice(0, 20);
  const bossUpdate = await db
    .from("profiles")
    .update({ display_name: null, company_name: null, username: handle })
    .eq("id", boss.id);
  if (bossUpdate.error) throw bossUpdate.error;
  const { data: profile, error } = await db.from("profiles").select("public_id").eq("id", person.id).single();
  if (error) throw error;

  await signIn(page, boss);
  await openApp(page, "/app/firma");
  await page.getByRole("button", { name: exact(L, "workers.add") }).first().click();
  const form = page.getByRole("dialog", { name: t("workers.form.newTitle") });
  await form.locator('[data-tutorial="worker-invite-existing"]').click();
  await form.locator("#worker-account").fill(profile.public_id!);
  await form.getByTestId("worker-find").click();
  await toInviteAccess(form);
  await form.getByRole("button", { name: exact(L, "workers.form.create") }).click();
  const sent = page.getByRole("dialog", { name: t("workers.form.inviteSent") });
  await sent.getByRole("button", { name: exact(L, "workers.form.done") }).click();

  // The owner sees until when the waiting invite holds.
  await expect(page.getByTestId("invite-waiting").first()).toContainText(/platí do/);

  // The invitee reads who invites: the @username, not "Někdo".
  const personContext = await page.context().browser()!.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  const personPage = await personContext.newPage();
  try {
    await signIn(personPage, person);
    await openApp(personPage, "/app/pozvanky");
    await expect(personPage.getByTestId("invite-card")).toContainText(`@${handle}`);
    await expect(personPage.getByTestId("invite-card")).not.toContainText(t("invites.someone"));
  } finally {
    await personContext.close();
  }
});

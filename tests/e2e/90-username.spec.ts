import { admin, e2eEmail, e2ePassword, findUserByEmail, signIn } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { exact, text } from "./support/i18n";
import { openApp, toInviteAccess } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

/**
 * 90 · a username for every account (34.4): a visitor registers → the
 * database already gave the account an @username from the name → the wizard
 * offers it prefilled, refuses a reserved name, says a taken one is taken with
 * three free ones, saves a new one → the owner of a company finds the account
 * by that @username and invites it. Outside production the header turns
 * public sign-up on for the tests' own accounts (as in 52).
 */
test.use({
  reducedMotion: "reduce",
  extraHTTPHeaders: { "accept-language": "cs-CZ,cs;q=0.9", "x-gradus-e2e-signup": "public" },
});

test("90 · registration → the account has an @username → change it in the wizard → invited by it", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  test.setTimeout(180_000);
  const boss = await accounts.create({ label: "username-boss" });
  const db = admin();
  const { data: bossProfile, error: bossError } = await db
    .from("profiles")
    .select("username")
    .eq("id", boss.id)
    .single();
  if (bossError) throw bossError;
  // Even an account made by the tests has one, from its e-mail ("e2e-username-boss-1a2b3c4d" → "e2e.1a2b3c4d").
  expect(bossProfile.username).toMatch(/^e2e\.[a-z0-9]{8}\d*$/);

  // Register with a name: the username comes from it, without diacritics.
  const tag = Date.now().toString(36);
  const email = e2eEmail("username-new");
  accounts.register(email);
  await page.goto("/registrace");
  await page.locator("#register-name").fill(`E2E Účet ${tag}`);
  await page.locator("#register-email").fill(email);
  await page.locator("#register-password").fill(e2ePassword());
  await page.getByTestId("register-terms").click();
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/app/, { timeout: 60_000 });

  const user = await findUserByEmail(email);
  expect(user).not.toBeNull();
  const generated = `e2e.ucet.${tag}`;
  const { data: created, error: createdError } = await db
    .from("profiles")
    .select("username, username_generated")
    .eq("id", user!.id)
    .single();
  if (createdError) throw createdError;
  expect(created).toEqual({ username: generated, username_generated: true });

  // The wizard: welcome → "Your name in Gradus", prefilled.
  const wizard = page.getByRole("dialog", { name: t("onboarding.title") });
  await wizard.getByRole("button", { name: exact(L, "onboarding.actions.start") }).click();
  await expect(wizard.getByRole("heading", { name: t("onboarding.username.title") })).toBeVisible();
  await expect(wizard.getByText(t("onboarding.username.description"))).toBeVisible();
  const field = wizard.locator("#onboarding-username");
  await expect(field).toHaveValue(generated);
  const message = wizard.getByTestId("onboarding-username-message");

  // A reserved name is refused at once; a taken one is taken, with three free ones.
  await field.fill("admin");
  await expect(message).toHaveText(t("profile.details.username.notAllowed"));
  await field.fill(bossProfile.username);
  await expect(message).toHaveText(t("profile.details.username.taken"));
  await expect(wizard.getByTestId("username-suggestions").getByRole("button")).toHaveCount(3);

  // A free one: green, saved with Continue.
  const chosen = `e2e_${tag}`.slice(0, 20);
  await field.fill(chosen);
  await expect(message).toHaveText(t("profile.details.username.available"));
  await wizard.getByRole("button", { name: exact(L, "onboarding.actions.next") }).click();
  // Connecting Claude (36.9) comes next; "Not now" leads on to the mode.
  await expect(wizard.getByRole("heading", { name: t("onboarding.claude.title", { appName: "Gradus" }) })).toBeVisible();
  await wizard.getByRole("button", { name: exact(L, "onboarding.claude.later") }).click();
  await expect(wizard.getByRole("heading", { name: t("onboarding.mode.title") })).toBeVisible();
  await expect
    .poll(async () => (await db.from("profiles").select("username, username_generated").eq("id", user!.id).single()).data)
    .toEqual({ username: chosen, username_generated: false });

  // The owner finds the account by the new @username and invites it.
  const bossContext = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague", reducedMotion: "reduce" });
  watchConsole(bossContext, consoleErrors);
  const bossPage = await bossContext.newPage();
  try {
    await signIn(bossPage, boss);
    await openApp(bossPage, "/app/firma");
    await bossPage.getByRole("button", { name: exact(L, "workers.add") }).first().click();
    const form = bossPage.getByRole("dialog", { name: t("workers.form.newTitle") });
    await form.locator('[data-tutorial="worker-invite-existing"]').click();
    await form.locator("#worker-account").fill(`@${chosen}`);
    await form.getByTestId("worker-find").click();
    await expect(form.getByTestId("invite-found-username")).toHaveText(`@${chosen}`);
    await toInviteAccess(form);
    await form.getByRole("button", { name: exact(L, "workers.form.create") }).click();
    const sent = bossPage.getByRole("dialog", { name: t("workers.form.inviteSent") });
    await expect(sent.getByTestId("invite-waiting-card")).toBeVisible();
  } finally {
    await bossContext.close();
  }

  const { data: invite } = await db
    .from("worker_invites")
    .select("invitee_id")
    .eq("invitee_id", user!.id)
    .maybeSingle();
  expect(invite?.invitee_id).toBe(user!.id);
});

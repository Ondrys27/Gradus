import { admin, signIn } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { exact, text } from "./support/i18n";

/**
 * The satisfaction survey on the dashboard (since 32.3 only for settled
 * accounts): never for a new account, not even one 20 days old with work
 * done (Váša got it on his second visit); for an account at least 30 days
 * old with 10 days in the app in the last 30 and 5 own records, never in
 * the first 2 minutes after opening the app; a close or an answer keeps the
 * moment and nothing is asked again for 60 days.
 */

const L = "cs";
const DAY = 24 * 60 * 60 * 1000;

test.use({ reducedMotion: "reduce" });

test("31 · satisfaction survey: never for a new account, only settled ones, 60 days apart", async ({
  page,
  accounts,
}) => {
  const account = await accounts.create({ label: "satisfaction" });
  const db = admin();
  const profile = () =>
    db
      .from("profiles")
      .select("feedback_last_at")
      .eq("id", account.id)
      .single()
      .then(({ data, error }) => {
        if (error) throw error;
        return data;
      });
  const age = (days: number) =>
    db
      .from("profiles")
      .update({ created_at: new Date(Date.now() - days * DAY).toISOString() })
      .eq("id", account.id);

  await signIn(page, account);
  const card = page.getByRole("region", { name: exact(L, "dashboard.satisfaction.title") });
  const dashboard = async () => {
    await page.goto("/app");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  };

  // A brand-new account is never asked.
  await dashboard();
  await expect(card).toHaveCount(0);

  // Work done: 12 days in the app and 5 own contacts.
  const sessions = await db.from("app_sessions").insert(
    Array.from({ length: 12 }, (_, index) => {
      const at = new Date(Date.now() - (index + 1) * DAY).toISOString();
      return { user_id: account.id, started_at: at, last_seen_at: at };
    }),
  );
  if (sessions.error) throw sessions.error;
  const contacts = await db.from("contacts").insert(
    Array.from({ length: 5 }, (_, index) => ({
      user_id: account.id,
      company_name: `E2E Firma ${index + 1}`,
      created_by: account.id,
    })),
  );
  if (contacts.error) throw contacts.error;

  // Twenty days old: still not asked (the old rule asked after 14).
  await age(20);
  await page.evaluate(() => window.localStorage.setItem("gradus.e2e.feedbackSettled", "1"));
  await dashboard();
  await expect(card).toHaveCount(0);

  // Forty days old: in the first minutes after opening the app, not yet…
  await age(40);
  await page.evaluate(() => window.localStorage.removeItem("gradus.e2e.feedbackSettled"));
  await dashboard();
  await page.waitForTimeout(1_500);
  await expect(card).toHaveCount(0);
  // …after them, yes (the e2e switch skips the two minutes).
  await page.evaluate(() => window.localStorage.setItem("gradus.e2e.feedbackSettled", "1"));
  await dashboard();
  await expect(card).toBeVisible();

  // A close keeps the moment: nothing for 60 days.
  await card.getByRole("button", { name: exact(L, "dashboard.satisfaction.close") }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(async () => (await profile()).feedback_last_at).not.toBeNull();
  const closed = new Date((await profile()).feedback_last_at ?? 0).getTime();
  expect(Math.abs(closed - Date.now())).toBeLessThan(5 * 60_000);
  await dashboard();
  await expect(card).toHaveCount(0);

  // Sixty-one days later: asked again; an answer is stored with its two texts.
  await db
    .from("profiles")
    .update({ feedback_last_at: new Date(Date.now() - 61 * DAY).toISOString() })
    .eq("id", account.id);
  await dashboard();
  const send = card.getByRole("button", { name: exact(L, "dashboard.satisfaction.submit") });
  await expect(send).toBeDisabled();
  await card.getByRole("radio", { name: exact(L, "dashboard.satisfaction.scoreLabel", { score: 4 }) }).click();
  await card.getByLabel(text(L, "dashboard.satisfaction.liked")).fill("Mapa milníků");
  await card.getByLabel(text(L, "dashboard.satisfaction.improve")).fill("Rychlejší kalendář");
  await send.click();
  await expect(page.getByRole("status").filter({ hasText: text(L, "dashboard.satisfaction.thanks") })).toBeVisible();
  await expect
    .poll(async () => {
      const { data } = await db
        .from("satisfaction_responses")
        .select("satisfaction, liked, improve")
        .eq("user_id", account.id);
      return data;
    })
    .toEqual([{ satisfaction: 4, liked: "Mapa milníků", improve: "Rychlejší kalendář" }]);
  await expect
    .poll(async () => Date.now() - new Date((await profile()).feedback_last_at ?? 0).getTime())
    .toBeLessThan(5 * 60_000);
  await dashboard();
  await expect(card).toHaveCount(0);
});

test("31 · the task ring shows only the percentage", async ({ page, accounts }) => {
  const account = await accounts.create({ label: "task-ring" });
  const db = admin();
  const { data: milestone, error } = await db
    .from("milestones")
    .insert({ user_id: account.id, title: "Ring" })
    .select("id")
    .single();
  if (error) throw error;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
  const tasks = await db.from("tasks").insert([
    {
      user_id: account.id,
      milestone_id: milestone.id,
      title: "Open today",
      due_date: today,
      status: "todo",
      completed_at: null,
    },
    {
      user_id: account.id,
      milestone_id: milestone.id,
      title: "Done today",
      due_date: today,
      status: "done",
      completed_at: new Date().toISOString(),
    },
  ]);
  if (tasks.error) throw tasks.error;

  await signIn(page, account);
  await page.goto("/app");
  const ring = page.getByRole("progressbar", {
    name: exact(L, "dashboard.tiles.tasks.ring", { done: 1, total: 2 }),
  });
  await expect(ring).toBeVisible();
  await expect(ring).toContainText("50");
  await expect(ring).not.toContainText("/");
});

import { admin, signIn, skipCompanyTutorial } from "./support/accounts";
import { expect, test, watchConsole } from "./support/fixtures";
import { text } from "./support/i18n";
import { openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

test.use({ reducedMotion: "reduce" });

/**
 * 34.2 in two browsers, the owner and a worker who works on tasks of a
 * milestone: the owner writes a comment that mentions the worker and asks
 * for work → the worker hears it in the bell, opens the task from it and
 * ticks the comment resolved → the owner sees it done and hears about it.
 * A link to Google Drive on a task shows as a card with its kind and the
 * paperclip in the list. A relay of two tasks: the second waits with a
 * lock, opens when the first is ticked off and its worker hears "you can
 * start".
 */
test("88 · tasks: comment with a mention → notification → resolved; Drive link; relay of two tasks", async ({
  page,
  browser,
  accounts,
  consoleErrors,
}) => {
  const owner = await accounts.create({ label: "task-comments-owner" });
  const person = await accounts.create({ label: "task-comments-worker" });
  const db = admin();
  const { error: workerError } = await db
    .from("workers")
    .insert({
      owner_id: owner.id,
      user_id: person.id,
      name: "E2E Ondra",
      email: person.email,
      status: "active",
    });
  if (workerError) throw workerError;
  await skipCompanyTutorial(person.id, owner.id);

  const { data: milestone, error: milestoneError } = await db
    .from("milestones")
    .insert({ user_id: owner.id, title: "E2E Kampaň", status: "active" })
    .select("id")
    .single();
  if (milestoneError) throw milestoneError;
  const task = async (title: string, assignee: string, position: number) => {
    const { data, error } = await db
      .from("tasks")
      .insert({
        user_id: owner.id,
        milestone_id: milestone.id,
        title,
        assignee_id: assignee,
        position,
      })
      .select("id")
      .single();
    if (error) throw error;
    return data.id as string;
  };
  const script = await task("E2E Připravit scénář", person.id, 0);
  const shoot = await task("E2E Natočit video", owner.id, 1);
  const publish = await task("E2E Zveřejnit video", person.id, 2);

  const notificationsOf = async (userId: string, taskId: string) => {
    const { data, error } = await db
      .from("account_notifications")
      .select("kind")
      .eq("user_id", userId)
      .eq("task_id", taskId);
    if (error) throw error;
    return data.map((row) => row.kind).sort();
  };

  // --- The owner: a comment that mentions the worker and asks for work ----------
  await signIn(page, owner);
  await openApp(page, `/app/milniky/${milestone.id}`);
  const row = (id: string) => page.locator(`[data-task-row="${id}"]`);
  await row(script).getByTestId("task-open").click();
  const panel = page.getByTestId("task-collab-panel");
  const field = panel.getByTestId("task-comment-field");
  await expect(field).toHaveAttribute("placeholder", t("taskCollab.thread.placeholder"));
  await field.fill("Zkrať prosím úvod, @E2E");
  await page.getByRole("option", { name: /E2E Ondra/ }).click();
  await panel.getByTestId("task-comment-needs-action").click();
  await field.press("Enter");
  const comment = panel.getByTestId("task-comment").first();
  await expect(comment).toHaveAttribute("data-needs-action", "open");
  await expect(comment).toContainText("@E2E Ondra");
  await expect.poll(() => notificationsOf(person.id, script)).toEqual(["task_review"]);

  // A link to Google Drive on the same task: a card with its kind.
  await panel.getByTestId("task-link-add").click();
  await panel.getByTestId("task-link-url").fill("drive.google.com/drive/folders/e2e-podklady");
  await panel.getByTestId("task-link-title").fill("Podklady ke kampani");
  await panel.getByTestId("task-link-save").click();
  const link = panel.getByTestId("task-link");
  await expect(link).toHaveAttribute("data-link-kind", "google_drive");
  await expect(link).toContainText("Podklady ke kampani");
  await expect(link).toContainText(t("taskCollab.files.kinds.google_drive"));
  await page.keyboard.press("Escape");
  await expect(row(script).getByTestId("task-badge-files")).toBeVisible();
  await expect(row(script).getByTestId("task-badge-review")).toBeVisible();

  // --- A relay: publishing waits for the shoot --------------------------------------
  await row(shoot).getByTestId("task-open").click();
  await page.getByTestId("relay-add").click();
  await page.getByTestId("relay-search").fill("Zveřejnit");
  await page.getByRole("option", { name: /E2E Zveřejnit video/ }).click();
  await expect(page.getByTestId("relay-unlock")).toContainText("E2E Zveřejnit video");
  await page.keyboard.press("Escape");
  await expect(row(publish).getByTestId("task-badge-blocked")).toContainText("E2E Natočit video");

  // --- The worker: the bell, the task from it, the comment resolved ------------------
  const workerContext = await browser.newContext({ locale: "cs-CZ", timezoneId: "Europe/Prague" });
  watchConsole(workerContext, consoleErrors);
  const workerPage = await workerContext.newPage();
  try {
    await signIn(workerPage, person);
    await openApp(workerPage, "/app");
    await expect(workerPage.getByTestId("inbox-count")).toBeVisible();
    await workerPage.getByTestId("inbox-bell").click();
    const notification = workerPage.locator(
      '[data-testid="inbox-notification"][data-kind="task_review"]',
    );
    await expect(notification).toContainText("E2E Připravit scénář");
    await notification.click();
    const dialog = workerPage.getByTestId("task-thread-dialog");
    await expect(dialog).toContainText("E2E Připravit scénář");
    const theirs = dialog.getByTestId("task-comment").first();
    await expect(theirs).toHaveAttribute("data-needs-action", "open");
    await theirs.getByTestId("task-comment-resolve").click();
    await expect(theirs).toHaveAttribute("data-needs-action", "resolved");
    await expect.poll(() => notificationsOf(owner.id, script)).toContain("task_review_resolved");

    // The owner sees it done.
    await page.reload();
    await row(script).getByTestId("task-open").click();
    await expect(page.getByTestId("task-comment").first()).toHaveAttribute(
      "data-needs-action",
      "resolved",
    );
    await page.keyboard.press("Escape");

    // --- The relay opens: the shoot is done, the worker may start ----------------------
    await row(shoot)
      .getByRole("checkbox", {
        name: t("milestones.tasks.checkDone", { title: "E2E Natočit video" }),
      })
      .click();
    await expect.poll(() => notificationsOf(person.id, publish)).toContain("task_unblocked");
    await expect(row(publish).getByTestId("task-badge-blocked")).toBeHidden();
    await workerPage.reload();
    await workerPage.getByTestId("inbox-bell").click();
    await expect(
      workerPage.locator('[data-testid="inbox-notification"][data-kind="task_unblocked"]'),
    ).toContainText("E2E Zveřejnit video");
  } finally {
    await workerContext.close();
  }
});

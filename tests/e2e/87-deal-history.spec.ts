import { admin, signIn } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { text } from "./support/i18n";
import { openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

test.use({ reducedMotion: "reduce" });

/**
 * Quick entry into a deal's history (33.1): write + Enter → the entry with
 * its time is on top and the field is ready again; a written draft survives
 * closing the deal; the author edits an entry ("upraveno"); N on a card of the
 * board opens the small window and writes there too.
 */
test("87 · deal history: write with Enter, keep the draft, edit, write from a card", async ({
  page,
  accounts,
}) => {
  const owner = await accounts.create({ label: "history-owner" });
  const db = admin();
  const { data: stage, error: stageError } = await db
    .from("pipeline_stages")
    .select("id")
    .eq("user_id", owner.id)
    .eq("is_won", false)
    .eq("is_lost", false)
    .order("position")
    .limit(1)
    .single();
  if (stageError) throw stageError;
  const title = "E2E Historie obchodu";
  const { data: deal, error: dealError } = await db
    .from("deals")
    .insert({ user_id: owner.id, stage_id: stage.id, title, assignee_id: owner.id })
    .select("id")
    .single();
  if (dealError) throw dealError;

  const entries = async () => {
    const { data, error } = await db
      .from("contact_activities")
      .select("content, actor_id, edited_at, contact_id")
      .eq("deal_id", deal.id)
      .order("created_at");
    if (error) throw error;
    return data;
  };

  await signIn(page, owner);
  await openApp(page, "/app/pipeline");
  const card = page.getByRole("button", { name: t("pipeline.card.open", { title }) });
  await card.click();
  const detail = page.getByRole("dialog", { name: t("pipeline.detail.title") });
  const field = detail.getByTestId("deal-entry-field");
  await expect(field).toHaveAttribute("placeholder", t("pipeline.history.placeholder"));

  // Write + Enter: on top at once, with today's time, written by the owner; the field is ready again.
  await field.fill("Klient chce slevu 10 %");
  await field.press("Enter");
  const first = detail.getByTestId("deal-entry").first();
  await expect(first.getByTestId("deal-entry-text")).toHaveText("Klient chce slevu 10 %");
  await expect(first.getByTestId("deal-entry-time")).toContainText("dnes");
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await expect
    .poll(entries)
    .toEqual([
      { content: "Klient chce slevu 10 %", actor_id: owner.id, edited_at: null, contact_id: null },
    ]);

  // A second entry right away: it goes on top.
  await field.fill("Pošlu nabídku do pátku");
  await field.press("Enter");
  await expect(detail.getByTestId("deal-entry").first().getByTestId("deal-entry-text")).toHaveText(
    "Pošlu nabídku do pátku",
  );
  await expect.poll(async () => (await entries()).length).toBe(2);

  // The author edits the first one: "upraveno".
  const older = detail.getByTestId("deal-entry").filter({ hasText: "Klient chce slevu" });
  await older.getByTestId("deal-entry-menu").click();
  await page.getByRole("menuitem", { name: t("pipeline.history.edit") }).click();
  const editField = older.getByTestId("deal-entry-field");
  await editField.fill("Klient chce slevu 15 %");
  await editField.press("Enter");
  await expect(older.getByTestId("deal-entry-text")).toHaveText("Klient chce slevu 15 %");
  await expect(older).toContainText(t("pipeline.history.edited"));
  await expect
    .poll(
      async () =>
        (await entries()).find((row) => row.content === "Klient chce slevu 15 %")?.edited_at,
    )
    .not.toBeNull();

  // A draft written and not saved survives closing the deal.
  await field.fill("Rozepsaný zápis");
  await detail.getByRole("button", { name: t("pipeline.detail.close") }).click();
  await expect(detail).toBeHidden();
  await card.click();
  await expect(detail.getByTestId("deal-entry-field")).toHaveValue("Rozepsaný zápis");
  await detail.getByRole("button", { name: t("pipeline.detail.close") }).click();
  await expect(detail).toBeHidden();

  // From the board: N on the chosen card opens the small window with only the field.
  await card.focus();
  await page.keyboard.press("n");
  const quick = page.getByRole("dialog", { name: t("pipeline.history.dialogTitle") });
  await expect(quick).toBeVisible();
  await expect(quick).toContainText(title);
  const quickField = quick.getByTestId("deal-entry-field");
  await expect(quickField).toBeFocused();
  await quickField.fill("Zavolal jsem, souhlasí");
  await quickField.press("Enter");
  await expect(quick.getByTestId("deal-entry-saved")).toBeVisible();
  await expect.poll(async () => (await entries()).length).toBe(3);
});

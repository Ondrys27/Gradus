import { admin, asUser, signIn } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { text } from "./support/i18n";
import { openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

test.use({ reducedMotion: "reduce" });

/**
 * 32.3: the owner is a person of the rewards too. Without a plan a won deal
 * pays the owner nothing; with "10 % of every won deal" (written by the
 * owner through row level security, as the plan editor does) the owner's
 * share of a won deal is there, "Ty" shows it first in Rewards and payouts,
 * the deal says who gets what of it, and paying it out books the owner's
 * draw in Finance, apart from the workers' rewards.
 */
test("84 · owner's reward: a won deal pays the owner's plan, split on the deal, paid as the owner's draw", async ({
  page,
  accounts,
}) => {
  test.setTimeout(120_000);
  const owner = await accounts.create({ label: "owner-reward" });
  const db = admin();
  const stage = async (key: string) => {
    const { data, error } = await db
      .from("pipeline_stages")
      .select("id")
      .eq("user_id", owner.id)
      .eq("system_key", key)
      .single();
    if (error) throw error;
    return data.id;
  };
  const lead = await stage("lead");
  const won = await stage("won");
  const winDeal = (title: string) =>
    asUser(owner, async (client) => {
      const { data, error } = await client
        .from("deals")
        .insert({ user_id: owner.id, stage_id: lead, title, value: 40000, currency: "CZK" })
        .select("id")
        .single();
      if (error) throw error;
      const moved = await client.from("deals").update({ stage_id: won }).eq("id", data.id);
      if (moved.error) throw moved.error;
      return data.id;
    });
  const ownerEntries = async () => {
    const { data, error } = await db
      .from("reward_entries")
      .select("amount, status, source_kind")
      .eq("worker_id", owner.id)
      .is("corrects_id", null);
    if (error) throw error;
    return data.map((entry) => `${entry.source_kind}:${Number(entry.amount)}:${entry.status}`);
  };

  // No plan: nothing changes.
  await winDeal("E2E Bez plánu");
  expect(await ownerEntries()).toEqual([]);

  // The owner's own plan: 10 % of every won deal, approved at once.
  await asUser(owner, async (client) => {
    const { data: plan, error } = await client
      .from("reward_plans")
      .insert({ space_id: owner.id, worker_id: owner.id, approval: "auto", currency: "CZK" })
      .select("id")
      .single();
    if (error) throw error;
    const rule = await client.from("reward_plan_rules").insert({
      plan_id: plan.id,
      space_id: owner.id,
      worker_id: owner.id,
      kind: "event",
      definition: {
        event: { key: "deal.won" },
        conditions: {},
        reward: { type: "percent", percent: 10 },
        limits: {},
        stack: "sum",
        undo: "cancel",
      },
    });
    if (rule.error) throw rule.error;
  });
  const deal = await winDeal("E2E Velká zakázka");
  await expect.poll(ownerEntries).toEqual(["deal:4000:approved"]);

  // Rewards and payouts: "Ty" first, with the plan.
  await signIn(page, owner);
  await openApp(page, "/app/firma?tab=rewards");
  const ownerRow = page.getByTestId("company-rewards-owner");
  await expect(ownerRow).toContainText(t("workers.rewardPlan.owner.you"));
  await expect(ownerRow).toContainText("4");
  await page.getByTestId("company-rewards-owner-open").click();
  const dialog = page.getByTestId("owner-rewards");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("reward-rule")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // The deal says who gets what of it.
  await openApp(page, `/app/pipeline?deal=${deal}`);
  const split = page.getByTestId("deal-reward-split");
  await expect(split).toBeVisible();
  await expect(split.getByTestId("deal-reward-share")).toContainText(t("workers.rewardPlan.dealSplit.you"));
  await expect(split.getByTestId("deal-reward-rest")).toContainText("36");

  // Paid out: the owner's draw in Finance, not a worker's reward.
  await openApp(page, "/app/firma?tab=rewards");
  await page.getByRole("checkbox", { name: t("workers.rewardPlan.company.select", { name: t("workers.rewardPlan.owner.you") }) }).click();
  await page.getByTestId("company-rewards-pay").click();
  await page.getByTestId("reward-payout-submit").click();
  await expect
    .poll(async () => {
      // A won deal books its income too; the payout is the only expense.
      const { data } = await db
        .from("transactions")
        .select("category, amount")
        .eq("user_id", owner.id)
        .eq("type", "expense");
      return (data ?? []).map((row) => `${row.category}:${Number(row.amount)}`);
    })
    .toEqual(["ownerDraw:4000"]);
  await expect.poll(ownerEntries).toEqual(["deal:4000:paid"]);
});

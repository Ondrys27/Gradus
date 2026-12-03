import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { admin, e2eEmail, e2ePassword, findUserByEmail, type Account } from "./support/accounts";
import { publicSignupEnabled } from "./support/env";
import { expect, test } from "./support/fixtures";
import { exact, text } from "./support/i18n";
import { totp } from "./support/totp";
import { waitForAdmin } from "./support/ui";

/**
 * 89 · where people come from (step 34.3): an administrator makes a tracked
 * link in Marketing → Links; a visitor opens its short link (the click is
 * counted, the first touch is kept in a cookie), looks around with another
 * UTM (the first touch stays), joins the waitlist (only while public sign-up
 * is off: the website hides the form otherwise) and registers. Both records
 * carry the source, campaign, content and link; the numbers show in
 * Marketing → Sources and Links, and through the connector's operator tools,
 * which an ordinary account does not get.
 */

const L = "cs" as const;

test.use({ reducedMotion: "reduce" });

async function signInToAdmin(page: Page, account: Account) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "locale", value: L, url: baseURL }]);
  await page.goto("/admin/prihlaseni");
  await page.locator("#admin-email").fill(account.email);
  await page.locator("#admin-password").fill(account.password);
  await page.getByRole("button", { name: exact(L, "admin.login.submit") }).click();
  await expect(page.getByText(text(L, "admin.login.secretLabel"))).toBeVisible();
  const secret = (await page.locator("code").first().textContent())?.trim() ?? "";
  await page.locator("#admin-code").fill(totp(secret));
  await page.getByRole("button", { name: exact(L, "admin.login.enrollSubmit") }).click();
  await page.getByRole("button", { name: exact(L, "admin.login.backupSkip") }).click();
  await expect(page.getByTestId("admin-dashboard")).toBeVisible();
  await waitForAdmin(page);
}

/** A connection of the connector for an account, made the way the consent screen stores it. */
async function connect(userId: string, clientId: string, level: "read" | "write") {
  const db = admin();
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  const grant = await db
    .from("mcp_grants")
    .insert({
      user_id: userId,
      space_id: userId,
      space_ids: [userId],
      client_id: clientId,
      client_name: "E2E Claude",
      level,
    })
    .select("id")
    .single();
  if (grant.error) throw grant.error;
  const token = randomBytes(32).toString("base64url");
  const stored = await db.from("oauth_tokens").insert({
    token_hash: createHash("sha256").update(token).digest("hex"),
    grant_id: grant.data.id,
    kind: "access",
    resource: `${baseURL.replace(/\/+$/, "")}/api/mcp`,
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  });
  if (stored.error) throw stored.error;
  return token;
}

async function mcp(request: APIRequestContext, token: string, method: string, params: Record<string, unknown> = {}) {
  const response = await request.post("/api/mcp", {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    },
    data: { jsonrpc: "2.0", id: 1, method, params },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as { result: Record<string, unknown> };
}

test("89 · a tracked link → waitlist and account with their source → Marketing and the connector", async ({
  page,
  browser,
  accounts,
}) => {
  test.setTimeout(240_000);
  const db = admin();
  const campaign = `e2e-${randomUUID().slice(0, 8)}`;
  const clientId = `e2e-client-${randomUUID()}`;
  const waitlistEmail = e2eEmail("waitlist-source");
  const visitorEmail = e2eEmail("signup-source");
  accounts.register(visitorEmail);
  let code = "";

  try {
    // --- The administrator makes the link -------------------------------------------
    const operator = await accounts.create({ label: "marketing" });
    const role = await db.from("user_roles").insert({ user_id: operator.id, role: "admin", level: "full" });
    if (role.error) throw role.error;
    await signInToAdmin(page, operator);
    await page.goto("/admin/marketing?tab=links");
    await waitForAdmin(page);
    const form = page.getByTestId("marketing-link-form");
    await form.getByLabel(exact(L, "admin.marketing.links.campaign")).fill(campaign);
    await form.getByLabel(exact(L, "admin.marketing.links.content")).fill("Video Boss Employee");
    await expect(form.getByText(text(L, "admin.marketing.links.savedAs", { key: "video-boss-employee" }))).toBeVisible();
    await page.getByTestId("marketing-link-create").click();
    const short = (await page.getByTestId("marketing-link-short").textContent())?.trim() ?? "";
    code = short.split("/x/")[1] ?? "";
    expect(code).toMatch(/^[a-z0-9]{6}$/);
    await expect(page.getByTestId("marketing-link-full")).toContainText(
      `utm_source=instagram&utm_medium=social&utm_campaign=${campaign}&utm_content=video-boss-employee&utm_id=${code}`,
    );

    // --- A visitor comes through the short link ---------------------------------------
    const visitor = await browser.newContext({
      locale: "cs-CZ",
      extraHTTPHeaders: { "accept-language": "cs-CZ,cs;q=0.9", "x-gradus-e2e-signup": "public" },
    });
    const guest = await visitor.newPage();
    await guest.goto(`/x/${code}`);
    await expect(guest).toHaveURL(new RegExp(`utm_campaign=${campaign}`));
    const firstTouch = (await visitor.cookies()).find((cookie) => cookie.name === "gradus_attr");
    expect(firstTouch?.httpOnly).toBe(true);
    // Another visit with another source keeps the first touch.
    await guest.goto("/cenik?utm_source=facebook&utm_campaign=other");
    expect((await visitor.cookies()).find((cookie) => cookie.name === "gradus_attr")?.value).toBe(firstTouch?.value);

    if (!publicSignupEnabled) {
      await guest.goto("/");
      await guest.locator("header").getByRole("button", { name: exact(L, "marketing.cta.waitlist") }).first().click();
      const dialog = guest.getByRole("dialog", { name: text(L, "marketing.waitlist.title") });
      await dialog.locator("#waitlist-email").fill(waitlistEmail);
      await dialog.locator("input[name=consent]").check();
      await dialog.locator("button[type=submit]").click();
      await expect(guest.getByRole("dialog").getByRole("status")).toBeVisible();
      const { data: entry } = await db
        .from("waitlist")
        .select("channel, utm_source, utm_campaign, utm_content, link_code, landing_page, device")
        .eq("email", waitlistEmail)
        .single();
      expect(entry).toEqual({
        channel: "instagram",
        utm_source: "instagram",
        utm_campaign: campaign,
        utm_content: "video-boss-employee",
        link_code: code,
        landing_page: "/",
        device: "desktop",
      });
    }

    // --- …and registers ----------------------------------------------------------------
    await guest.goto("/registrace");
    await guest.locator("#register-name").fill("E2E Zdroj");
    await guest.locator("#register-email").fill(visitorEmail);
    await guest.locator("#register-password").fill(e2ePassword());
    await guest.getByTestId("register-terms").click();
    await guest.locator("form button[type=submit]").click();
    await expect(guest).toHaveURL(/\/app/, { timeout: 60_000 });
    const user = await findUserByEmail(visitorEmail);
    expect(user).not.toBeNull();
    const { data: source } = await db
      .from("signup_attribution")
      .select("channel, utm_campaign, utm_content, link_code")
      .eq("user_id", user!.id)
      .single();
    expect(source).toEqual({
      channel: "instagram",
      utm_campaign: campaign,
      utm_content: "video-boss-employee",
      link_code: code,
    });
    await visitor.close();

    // --- The numbers in Marketing ------------------------------------------------------
    const joined = publicSignupEnabled ? "0" : "1";
    await page.goto("/admin/marketing?internal=1&by=campaign");
    await waitForAdmin(page);
    const row = page.locator(`[data-testid="marketing-row"][data-key="${campaign}"]`);
    await expect(row.getByTestId("marketing-row-accounts")).toHaveText("1");
    await expect(row.getByTestId("marketing-row-waitlist")).toHaveText(joined);
    await page.goto("/admin/marketing?tab=links&internal=1");
    await waitForAdmin(page);
    const link = page.getByTestId("marketing-link-row").filter({ hasText: `/x/${code}` });
    await expect(link).toBeVisible();

    // --- …and through the connector, for the operator only -----------------------------
    const client = await db.from("oauth_clients").insert({
      id: clientId,
      kind: "dcr",
      client_name: "E2E Claude",
      redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
    });
    if (client.error) throw client.error;
    const operatorToken = await connect(operator.id, clientId, "read");
    const list = await mcp(page.request, operatorToken, "tools/list");
    const names = (list.result.tools as { name: string }[]).map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(["waitlist_stats", "signup_stats", "link_stats"]));
    expect(names).not.toContain("create_tracked_link");

    const signups = await mcp(page.request, operatorToken, "tools/call", {
      name: "signup_stats",
      arguments: { groupBy: "campaign", includeTests: true },
    });
    const signupRows = (signups.result.structuredContent as { result: { rows: { key: string; accounts: number }[] } })
      .result.rows;
    expect(signupRows.find((item) => item.key === campaign)?.accounts).toBe(1);
    const waitlist = await mcp(page.request, operatorToken, "tools/call", {
      name: "waitlist_stats",
      arguments: { groupBy: "link", includeTests: true },
    });
    const waitlistRows = (waitlist.result.structuredContent as { result: { rows: { key: string; joined: number; clicks: number }[] } })
      .result.rows;
    const byLink = waitlistRows.find((item) => item.key === code);
    expect(byLink?.clicks).toBeGreaterThanOrEqual(1);
    expect(byLink?.joined ?? 0).toBe(Number(joined));
    expect(JSON.stringify([signups, waitlist])).not.toContain(visitorEmail);

    // An ordinary account has none of it.
    const ordinaryToken = await connect(user!.id, clientId, "write");
    const ordinary = await mcp(page.request, ordinaryToken, "tools/list");
    expect((ordinary.result.tools as { name: string }[]).map((tool) => tool.name)).not.toContain("signup_stats");
    const refused = await mcp(page.request, ordinaryToken, "tools/call", { name: "signup_stats", arguments: {} });
    expect(refused.result.isError).toBe(true);
  } finally {
    await db.from("oauth_clients").delete().eq("id", clientId);
    if (code) await db.from("tracked_links").delete().eq("code", code);
    await db.from("waitlist").delete().eq("email", waitlistEmail);
  }
});

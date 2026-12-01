import http from "node:http";
import type { AddressInfo } from "node:net";
import { admin, signIn, userClient } from "./support/accounts";
import { expect, test } from "./support/fixtures";
import { exact, text, within } from "./support/i18n";
import { dismissCelebrationsAutomatically, openApp } from "./support/ui";

const L = "cs" as const;
const t = (key: string, values?: Record<string, string | number>) => text(L, key, values);

/**
 * A small company website on this machine (31.3): robots.txt forbids one
 * part, the home page links to its contact page, which has the address. The
 * dev server may reach 127.0.0.1 only for e2e accounts; production never.
 */
function startWebsite() {
  const requests: { path: string; agent: string }[] = [];
  const server = http.createServer((request, response) => {
    const path = request.url ?? "/";
    requests.push({ path, agent: String(request.headers["user-agent"] ?? "") });
    const html = (body: string) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(`<!DOCTYPE html><html lang="cs"><body>${body}</body></html>`);
    };
    if (path === "/robots.txt") {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("User-agent: *\nDisallow: /zakazano/\n");
    } else if (path === "/") {
      html('<h1>Kavárna E2E</h1><nav><a href="/kontakt">Kontakt</a></nav><p>Vítejte.</p>');
    } else if (path === "/kontakt") {
      html(
        '<p>Rezervace: <a href="mailto:kavarna.e2e@seznam.cz">kavarna.e2e@seznam.cz</a></p>' +
          '<p>Potvrzení chodí z noreply@seznam.cz</p><img src="/logo@2x.png" alt="">',
      );
    } else if (path === "/druha/") {
      html('<p>Pište na <a href="mailto:pekarna.e2e@gmail.com">pekarna.e2e@gmail.com</a></p>');
    } else {
      response.writeHead(404, { "content-type": "text/html" });
      response.end("<p>nic</p>");
    }
  });
  return new Promise<{ base: string; requests: typeof requests; close: () => Promise<void> }>(
    (resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const { port } = server.address() as AddressInfo;
        resolve({
          base: `http://127.0.0.1:${port}`,
          requests,
          close: () =>
            new Promise<void>((done) => {
              server.closeAllConnections();
              server.close(() => done());
            }),
        });
      });
    },
  );
}

test("80 · e-mails of contacts are found on the company's website: in bulk, one by one, politely", async ({
  page,
  accounts,
}) => {
  const site = await startWebsite();
  try {
    const account = await accounts.create({ label: "contact-emails" });
    const client = await userClient(account.email, account.password);
    const { data: seeded, error } = await client
      .from("contacts")
      .insert([
        { user_id: account.id, company_name: "E2E Kavárna", website: `${site.base}/` },
        {
          user_id: account.id,
          company_name: "E2E Zakázaný web",
          website: `${site.base}/zakazano/`,
        },
      ])
      .select("id, company_name");
    if (error) throw error;
    await client.auth.signOut();
    const cafe = seeded!.find((row) => row.company_name === "E2E Kavárna")!;
    const forbidden = seeded!.find((row) => row.company_name === "E2E Zakázaný web")!;

    await signIn(page, account);
    await dismissCelebrationsAutomatically(page, L);

    // In bulk: "Find e-mails…" lists both, all chosen, with the note on the rules.
    await openApp(page, "/app/kontakty");
    await page
      .getByRole("button", { name: exact(L, "contacts.actions.more") })
      .first()
      .click();
    await page.getByRole("menuitem", { name: exact(L, "contacts.emailLookup.bulk.open") }).click();
    const dialog = page.getByRole("dialog", { name: t("contacts.emailLookup.bulk.title") });
    await expect(dialog.getByText("E2E Kavárna")).toBeVisible();
    await expect(dialog.getByText("E2E Zakázaný web")).toBeVisible();
    await expect(dialog.getByText(within(L, "contacts.emailLookup.legal"))).toBeVisible();
    await dialog
      .getByRole("button", { name: exact(L, "contacts.emailLookup.bulk.submit", { count: 2 }) })
      .click();
    await expect(dialog).toBeHidden();

    // The open list works the queue off and says how it went.
    await expect(page.getByText(/E-mail jsem našel u 1 z 2/i)).toBeVisible({ timeout: 90_000 });
    const row = page.locator("main tr", { hasText: "E2E Kavárna" });
    await expect(row.getByText("kavarna.e2e@seznam.cz")).toBeVisible();
    await expect(row.getByText(t("contacts.emailLookup.fromWeb"), { exact: true })).toBeVisible();

    const db = admin();
    const { data: saved } = await db
      .from("contacts")
      .select("id, email, email_source, email_source_url, email_confidence, email_extra")
      .in("id", [cafe.id, forbidden.id]);
    expect(saved!.find((c) => c.id === cafe.id)).toMatchObject({
      email: "kavarna.e2e@seznam.cz",
      email_source: "web",
      email_source_url: `${site.base}/kontakt`,
      email_confidence: "medium",
      email_extra: [],
    });
    expect(saved!.find((c) => c.id === forbidden.id)).toMatchObject({
      email: null,
      email_source: null,
    });

    // Politely: robots.txt first, our User-Agent, nothing robots.txt forbids, no images.
    expect(site.requests[0]!.path).toBe("/robots.txt");
    expect(site.requests.every((request) => /GradusBot\/1\.0/.test(request.agent))).toBe(true);
    expect(site.requests.map((request) => request.path)).not.toContain("/zakazano/");
    expect(site.requests.map((request) => request.path)).not.toContain("/logo@2x.png");

    // The detail says where the address came from.
    await openApp(page, `/app/kontakty/${cafe.id}`);
    await expect(
      page.getByText(t("contacts.emailLookup.fromWeb"), { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "127.0.0.1/kontakt" })).toBeVisible();

    // The forbidden website: the contact says why, and offers to try again.
    await openApp(page, `/app/kontakty/${forbidden.id}`);
    await expect(
      page
        .getByText(t("contacts.emailLookup.status.failed"))
        .or(page.getByText(t("contacts.emailLookup.status.robots"))),
    ).toBeVisible();

    // One by one: a contact whose website changed, from its detail.
    await db
      .from("contacts")
      .update({ website: `${site.base}/druha/` })
      .eq("id", forbidden.id);
    await openApp(page, `/app/kontakty/${forbidden.id}`);
    await page.getByRole("button", { name: exact(L, "contacts.emailLookup.find") }).click();
    await expect(page.getByText("pekarna.e2e@gmail.com")).toBeVisible({ timeout: 60_000 });
    await expect(
      page.getByText(t("contacts.emailLookup.fromWeb"), { exact: true }).first(),
    ).toBeVisible();

    // Only numbers in analytics, never addresses or websites.
    const { data: events } = await db
      .from("analytics_events")
      .select("event, props")
      .eq("owner_id", account.id)
      .in("event", ["contact_emails_requested", "contact_emails_processed"]);
    expect(events!.map((event) => event.event)).toEqual(
      expect.arrayContaining(["contact_emails_requested", "contact_emails_processed"]),
    );
    expect(JSON.stringify(events)).not.toMatch(/@|127\.0\.0\.1/);
  } finally {
    await site.close();
  }
});

// @vitest-environment node
//
// Where people come from (step 34.3): the first touch with a waitlist entry
// and a new account, tracked links with clicks, the numbers for the
// administration and the connector, and the invitation of the waitlist. No
// client reads or writes any of it; links are made only for an owner or an
// administrator of the app (the administration with a live admin session),
// into admin_audit; the numbers are counts, the tests' addresses and the
// internal accounts left out unless asked. Runs every migration in PGlite
// with the same Supabase stubs as promo-codes-schema.test.ts.

import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGLITE_EXTENSIONS } from "./pglite-extensions";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../../supabase/migrations");

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
$$;
create schema extensions;
create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid
);
create function storage.foldername(name text) returns text[] language plpgsql as $$
declare _parts text[];
begin
  _parts := string_to_array(name, '/');
  return _parts[1:array_length(_parts, 1) - 1];
end $$;
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to authenticated;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role, supabase_auth_admin;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant all on functions to authenticated, service_role;
alter default privileges in schema public grant all on sequences to authenticated, service_role;
`;

type Row = Record<string, unknown>;
let db: PGlite;

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function asServer() {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false);`,
  );
}
async function asServiceRole() {
  await asServer();
  await db.exec(`set role service_role;`);
}
async function asUser(uid: string, aal: "aal1" | "aal2" = "aal1") {
  const now = Math.floor(Date.now() / 1000);
  const amr = [{ method: "password", timestamp: now - 60 }];
  if (aal === "aal2") amr.unshift({ method: "totp", timestamp: now - 30 });
  const claims = JSON.stringify({ sub: uid, aal, session_id: crypto.randomUUID(), amr });
  await asServer();
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await db.exec(`set role authenticated;`);
}
async function createAuthUser(email = `${crypto.randomUUID()}@example.com`) {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, '{"locale":"cs"}') returning id`,
    [email],
  );
  return id;
}

let appOwner: string;
let staff: string;
const TODAY = new Date().toISOString().slice(0, 10);

async function joinWaitlist(email: string, values: Partial<Record<string, string | null>> = {}, confirmed = true) {
  await asServer();
  await db.query(
    `insert into waitlist (email, locale, source, channel, utm_campaign, utm_content, link_code, confirmed_at)
     values ($1, 'cs', 'web', $2, $3, $4, $5, $6)`,
    [
      email,
      values.channel ?? "direct",
      values.campaign ?? null,
      values.content ?? null,
      values.link ?? null,
      confirmed ? new Date().toISOString() : null,
    ],
  );
}

async function attribute(user: string, values: Partial<Record<string, string | null>> = {}) {
  await asServer();
  await db.query(
    `insert into signup_attribution (user_id, channel, utm_campaign, utm_content, link_code)
     values ($1, $2, $3, $4, $5)`,
    [user, values.channel ?? "direct", values.campaign ?? null, values.content ?? null, values.link ?? null],
  );
}

async function stats(group: string, internal = false) {
  await asServiceRole();
  const result = await rows<Record<string, string | number | null>>(
    `select key, clicks::int, waitlist::int, confirmed::int, with_account::int, accounts::int, paying::int
     from marketing_stats($1::date, $1::date, $2, $3)`,
    [TODAY, group, internal],
  );
  await asServer();
  return result;
}

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  appOwner = await createAuthUser(); // first account = owner of the app
  staff = await createAuthUser();
  await asServer();
  await db.query(`insert into user_roles (user_id, role) values ($1, 'admin')`, [staff]);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("access", () => {
  it("lets no client read or write the attribution, the links or their clicks", async () => {
    const user = await createAuthUser();
    for (const uid of [user, appOwner]) {
      await asUser(uid, "aal2");
      for (const table of ["signup_attribution", "tracked_links", "tracked_link_clicks", "waitlist"]) {
        await expect(db.query(`select 1 from ${table} limit 1`), table).rejects.toThrow(/permission denied/);
      }
      await expect(
        db.query(`insert into signup_attribution (user_id, channel) values ($1, 'instagram')`, [uid]),
      ).rejects.toThrow(/permission denied/);
      await expect(
        db.query(`insert into tracked_links (code, channel, campaign) values ('abcdef', 'instagram', 'x')`),
      ).rejects.toThrow(/permission denied/);
    }
    await asServer();
  });

  it("keeps the numbers, the clicks and the invitation to the server", async () => {
    await asUser(appOwner, "aal2");
    for (const sql of [
      `select * from marketing_stats(current_date, current_date, 'source', false)`,
      `select * from marketing_link_stats(current_date, current_date, false)`,
      `select * from marketing_waitlist_overview(false)`,
      `select * from waitlist_invite_claim(10, null, false)`,
      `select waitlist_invite_release(array[gen_random_uuid()])`,
      `select * from tracked_link_click('abcdef', true)`,
      `select tracked_link_create('${appOwner}', 'instagram', 'x', null, '/', 'mcp', null)`,
    ]) {
      await expect(db.query(sql), sql).rejects.toThrow(/permission denied/);
    }
    await asServer();
  });
});

describe("tracked links", () => {
  const create = (campaign: string, content: string | null = null, target = "/") =>
    db.query<{ r: { id: string; code: string; created: boolean } }>(
      `select admin_tracked_link_create('instagram', $1, $2, $3, null) as r`,
      [campaign, content, target],
    );

  it("are made by the owner or an administrator with a live session, once per combination, into admin_audit", async () => {
    const user = await createAuthUser();
    await asUser(user, "aal2");
    await expect(create("launch")).rejects.toThrow(/admin_required/);
    await asUser(staff, "aal1");
    await expect(create("launch")).rejects.toThrow(/admin_required/);

    await asUser(staff, "aal2");
    const first = (await create("launch", "video-boss-employee")).rows[0]!.r;
    expect(first.created).toBe(true);
    expect(first.code).toMatch(/^[a-z0-9]{6}$/);
    const again = (await create("launch", "video-boss-employee")).rows[0]!.r;
    expect(again).toEqual({ id: first.id, code: first.code, created: false });
    const other = (await create("launch", "video-boss-employee", "/cenik")).rows[0]!.r;
    expect(other.id).not.toBe(first.id);
    await expect(create("Launch Dec")).rejects.toThrow(/invalid_value/);
    await expect(create("launch", null, "https://evil.example")).rejects.toThrow(/invalid_value/);

    await asServer();
    const audit = await rows<{ user_id: string; detail: Row }>(
      `select user_id, detail from admin_audit where target = 'marketing.links' and detail->>'link' = $1`,
      [first.id],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ user_id: staff, detail: { channel: "instagram", via: "admin" } });
  });

  it("are made for the connector only for who holds a role", async () => {
    const user = await createAuthUser();
    await asServiceRole();
    await expect(
      db.query(`select tracked_link_create($1, 'facebook', 'mcp-test', null, '/', 'mcp', null)`, [user]),
    ).rejects.toThrow(/admin_required/);
    const { r } = await one<{ r: { created: boolean } }>(
      `select tracked_link_create($1, 'facebook', 'mcp-test', null, '/', 'mcp', null) as r`,
      [appOwner],
    );
    expect(r.created).toBe(true);
    await asServer();
  });

  it("count a click per day and hand the redirect its parameters; a robot is not counted", async () => {
    await asUser(staff, "aal2");
    const { code } = (await create("clicks", "reel-1")).rows[0]!.r;
    await asServiceRole();
    const link = await one(`select * from tracked_link_click($1, true)`, [code]);
    expect(link).toEqual({ channel: "instagram", campaign: "clicks", content: "reel-1", target_path: "/", code });
    await db.query(`select * from tracked_link_click($1, true)`, [code]);
    await db.query(`select * from tracked_link_click($1, false)`, [code]);
    expect(await rows(`select * from tracked_link_click('zzzzzz', true)`)).toEqual([]);
    expect(await rows(`select * from tracked_link_click('../x', true)`)).toEqual([]);
    await asServer();
    const { clicks } = await one<{ clicks: number }>(
      `select sum(c.clicks)::int as clicks from tracked_link_clicks c join tracked_links l on l.id = c.link_id where l.code = $1`,
      [code],
    );
    expect(clicks).toBe(2);
  });
});

describe("the numbers", () => {
  it("count waitlist entries, accounts, paying ones and clicks by channel, campaign and content", async () => {
    await asUser(staff, "aal2");
    const { r } = await one<{ r: { code: string } }>(
      `select admin_tracked_link_create('tiktok', 'numbers', 'clip-a', '/', null) as r`,
    );
    await asServiceRole();
    await db.query(`select * from tracked_link_click($1, true)`, [r.code]);
    await db.query(`select * from tracked_link_click($1, true)`, [r.code]);

    await joinWaitlist("numbers-1@example.com", { channel: "tiktok", campaign: "numbers", content: "clip-a", link: r.code });
    await joinWaitlist("numbers-2@example.com", { channel: "tiktok", campaign: "numbers", content: "clip-b" }, false);
    await joinWaitlist("e2e-numbers@gradus.local", { channel: "tiktok", campaign: "numbers" });
    const later = await createAuthUser("numbers-1@example.com");
    await attribute(later, { channel: "tiktok", campaign: "numbers", content: "clip-a", link: r.code });
    await asServer();
    await db.query(`insert into payments (user_id, amount, currency, status) values ($1, 290, 'CZK', 'paid')`, [later]);
    const tester = await createAuthUser("e2e-numbers-acc@gradus.local");
    await attribute(tester, { channel: "tiktok", campaign: "numbers" });

    const bySource = (await stats("source")).find((row) => row.key === "tiktok");
    expect(bySource).toEqual({
      key: "tiktok",
      clicks: 2,
      waitlist: 2,
      confirmed: 1,
      with_account: 1,
      accounts: 1,
      paying: 1,
    });
    const withTests = (await stats("source", true)).find((row) => row.key === "tiktok");
    expect(withTests).toMatchObject({ waitlist: 3, accounts: 2 });

    const byContent = await stats("content");
    expect(byContent.find((row) => row.key === "clip-b")).toMatchObject({ waitlist: 1, accounts: 0, clicks: 0 });
    expect(byContent.find((row) => row.key === "clip-a")).toMatchObject({ waitlist: 1, accounts: 1, clicks: 2 });

    const byDay = await stats("day");
    expect(byDay.map((row) => row.key)).toEqual([TODAY]);
    const all = await stats("all");
    expect(all).toHaveLength(1);
    expect(all[0]!.key).toBe("all");

    await asServiceRole();
    const link = await one<Record<string, number | string>>(
      `select code, clicks::int, waitlist::int, accounts::int, paying::int
       from marketing_link_stats($1::date, $1::date, false) where code = $2`,
      [TODAY, r.code],
    );
    expect(link).toEqual({ code: r.code, clicks: 2, waitlist: 1, accounts: 1, paying: 1 });
    await expect(db.query(`select * from marketing_stats($1::date, $1::date, 'email', false)`, [TODAY])).rejects.toThrow(
      /invalid_value/,
    );
    // Counts only: nothing of the result names an address.
    expect(JSON.stringify(await stats("link", true))).not.toContain("@");
    await asServer();
  });
});

describe("the invitation of the waitlist", () => {
  it("takes confirmed addresses without an account once, and gives failed ones back", async () => {
    await joinWaitlist("invite-a@example.com");
    await joinWaitlist("invite-b@example.com");
    await joinWaitlist("invite-c@example.com", {}, false);
    await joinWaitlist("invite-d@example.com");
    await createAuthUser("invite-d@example.com");
    await joinWaitlist("e2e-invite@gradus.local");

    await asServiceRole();
    const before = await one<Record<string, number>>(
      `select invitable::int from marketing_waitlist_overview(false)`,
    );
    const first = await rows<{ email: string; locale: string }>(
      `select email, locale from waitlist_invite_claim(200, 'LAUNCH1', false)`,
    );
    const emails = first.map((row) => row.email);
    expect(emails).toEqual(expect.arrayContaining(["invite-a@example.com", "invite-b@example.com"]));
    expect(emails).not.toContain("invite-c@example.com");
    expect(emails).not.toContain("invite-d@example.com");
    expect(emails).not.toContain("e2e-invite@gradus.local");
    expect(first).toHaveLength(before.invitable!);
    expect(await rows(`select * from waitlist_invite_claim(200, 'LAUNCH1', false)`)).toEqual([]);

    const { id } = await one<{ id: string }>(`select id from waitlist where email = 'invite-a@example.com'`);
    expect(await one(`select waitlist_invite_release(array[$1::uuid]) as n`, [id])).toEqual({ n: 1 });
    const again = await rows<{ email: string }>(`select email from waitlist_invite_claim(5, null, false)`);
    expect(again.map((row) => row.email)).toEqual(["invite-a@example.com"]);
    await expect(db.query(`select * from waitlist_invite_claim(0, null, false)`)).rejects.toThrow(/invalid_value/);
    await expect(db.query(`select * from waitlist_invite_claim(5, 'bad code', false)`)).rejects.toThrow(/invalid_value/);

    const overview = await one<Record<string, number>>(
      `select total::int, confirmed::int, with_account::int, invited::int, invitable::int from marketing_waitlist_overview(false)`,
    );
    expect(overview.invitable).toBe(0);
    expect(overview.invited).toBeGreaterThanOrEqual(2);
    await asServer();
    const stored = await one<{ invite_promo_code: string | null }>(
      `select invite_promo_code from waitlist where email = 'invite-b@example.com'`,
    );
    expect(stored.invite_promo_code).toBe("LAUNCH1");
  });
});

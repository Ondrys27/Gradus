// @vitest-environment node
//
// Step 32.4: deployments (server only, recorded once), the origin of every
// error (development errors hidden from the log, the badge and the summary
// unless asked), and trusted devices of the administration (off by default,
// switched by the owner with the code, a trusted aal1 session passes the
// gate but never the sensitive actions). Runs every migration in PGlite.

import { createHash, randomBytes } from "node:crypto";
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
const sessions = new Map<string, string>();
let owner: string;
let admin: string;
let user: string;
let tester: string;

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
function claimsOf(uid: string, aal: "aal1" | "aal2", sessionId = sessions.get(uid)) {
  const now = Math.floor(Date.now() / 1000);
  const amr: { method: string; timestamp: number }[] = [{ method: "password", timestamp: now - 60 }];
  if (aal === "aal2") amr.unshift({ method: "totp", timestamp: now - 30 });
  return JSON.stringify({ sub: uid, aal, session_id: sessionId, amr });
}
async function setClaims(uid: string, aal: "aal1" | "aal2", sessionId?: string) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claimsOf(uid, aal, sessionId)]);
}
async function asUser(uid: string, aal: "aal1" | "aal2" = "aal2", sessionId?: string) {
  await asServer();
  await setClaims(uid, aal, sessionId);
  await db.exec(`set role authenticated;`);
}
async function touch(): Promise<{ status: string; role?: string; factor?: string }> {
  return (await one<{ r: { status: string; factor?: string } }>(`select public.admin_session_touch(true) as r`)).r;
}
async function createAuthUser(email = `${crypto.randomUUID()}@example.com`) {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ locale: "cs" })],
  );
  sessions.set(id, crypto.randomUUID());
  return id;
}
function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: createHash("sha256").update(token).digest("hex") };
}

let codeSeq = 0;
async function recordError(input: {
  fingerprint?: string;
  userId?: string | null;
  environment?: string;
  hint?: string | null;
  transport?: string;
  version?: string;
  country?: string | null;
}) {
  await asServer();
  codeSeq += 1;
  const code = `GR-${String(codeSeq).padStart(6, "0")}`;
  const { outcome } = await one<{ outcome: string }>(
    `select outcome from public.error_event_record(
       _code => $1, _fingerprint => $2, _source => 'route', _page => '/app', _message => 'TypeError: x',
       _user_id => $3, _app_version => $4, _transport => $5, _environment => $6, _origin_hint => $7,
       _country => $8)`,
    [
      code,
      input.fingerprint ?? "0123456789abcdef",
      input.userId ?? null,
      input.version ?? "abc1234",
      input.transport ?? "resend",
      input.environment ?? "production",
      input.hint ?? null,
      input.country ?? null,
    ],
  );
  expect(outcome).toBe("created");
  return (await one<{ origin: string; environment: string; country: string | null }>(
    `select origin, environment, country from public.error_events where code = $1`,
    [code],
  ));
}

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  owner = await createAuthUser(); // first account = owner
  admin = await createAuthUser();
  user = await createAuthUser();
  tester = await createAuthUser(`e2e-${crypto.randomUUID().slice(0, 8)}@gradus.local`);
  await asServer();
  await db.query(`insert into public.user_roles (user_id, role, level) values ($1, 'admin', 'full')`, [admin]);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("deployments", () => {
  it("are closed to clients", async () => {
    await asUser(owner);
    await expect(db.query(`select 1 from public.deployments limit 1`)).rejects.toThrow(/permission denied/);
    await expect(
      db.query(`select public.deployment_record('abc1234', 'abc1234', 'production')`),
    ).rejects.toThrow(/permission denied/);
  });

  it("are recorded once per version, with commits and migrations", async () => {
    await asServer();
    const commits = JSON.stringify([
      { sha: "abc1234def", subject: "Add things", author: "Ondřej", claude: true, files: 3 },
    ]);
    const first = await one<{ r: boolean }>(
      `select public.deployment_record('abc1234', 'abc1234def', 'production', 'main', now(), null, $1::jsonb, 3,
         array['20261224090000_k32_changes_trusted_devices']) as r`,
      [commits],
    );
    const second = await one<{ r: boolean }>(
      `select public.deployment_record('abc1234', 'abc1234def', 'production') as r`,
    );
    expect(first.r).toBe(true);
    expect(second.r).toBe(false);
    const row = await one<{ files_changed: number; commits: unknown[]; migrations: string[] }>(
      `select files_changed, commits, migrations from public.deployments where version = 'abc1234'`,
    );
    expect(row.files_changed).toBe(3);
    expect(row.commits).toHaveLength(1);
    expect(row.migrations).toEqual(["20261224090000_k32_changes_trusted_devices"]);
    // Without the migration history table (tests), "applied" is unknown.
    const applied = await rows<{ applied: boolean | null }>(
      `select applied from public.admin_applied_migrations(array['20261224090000_x'])`,
    );
    expect(applied).toEqual([{ applied: null }]);
  });

  it("refuse a malformed commit or a private repository link", async () => {
    await asServer();
    await expect(
      db.query(`select public.deployment_record('v2', 'not-a-sha', 'production')`),
    ).rejects.toThrow(/check/);
    await expect(
      db.query(
        `select public.deployment_record('v3', 'abcdef1', 'production', _repo_url => 'https://evil.example/x')`,
      ),
    ).rejects.toThrow(/check/);
  });
});

describe("the origin of an error", () => {
  it("tells users, internal accounts, development, systems and visitors apart", async () => {
    expect((await recordError({ userId: user })).origin).toBe("user");
    expect((await recordError({ userId: owner })).origin).toBe("internal");
    expect((await recordError({ userId: admin })).origin).toBe("internal");
    expect((await recordError({ userId: tester })).origin).toBe("dev");
    expect((await recordError({ userId: user, environment: "development" })).origin).toBe("dev");
    expect((await recordError({ userId: user, environment: "preview" })).origin).toBe("dev");
    expect((await recordError({ userId: user, transport: "mock" })).origin).toBe("dev");
    expect((await recordError({ hint: "system" })).origin).toBe("system");
    const visitor = await recordError({ country: "CZ" });
    expect(visitor.origin).toBe("anonymous");
    expect(visitor.country).toBe("CZ");
    // An unknown environment is production; a bad country is dropped.
    const odd = await recordError({ environment: "staging", country: "cz" });
    expect(odd.environment).toBe("production");
    expect(odd.country).toBeNull();
  });

  it("hides development errors from the log, the badge and the new errors of a version", async () => {
    const devOnly = "fedcba9876543210";
    const mixed = "aaaabbbbccccdddd";
    await recordError({ fingerprint: devOnly, userId: tester, version: "dev" });
    await recordError({ fingerprint: mixed, userId: tester, version: "dev" });
    await recordError({ fingerprint: mixed, userId: user, version: "fff0001" });
    // Back to back the two get the same time here; the first version came first.
    await asServer();
    await db.query(
      `update public.error_events set created_at = created_at - interval '1 minute'
        where fingerprint = $1 and app_version = 'fff0001'`,
      [mixed],
    );
    await recordError({ fingerprint: mixed, userId: user, version: "fff0002" });

    await asServer();
    const today = new Date().toISOString().slice(0, 10);
    const shown = await rows<{ fingerprint: string; origins: string[]; top_user: string; first_version: string }>(
      `select fingerprint, origins, top_user, first_version from public.admin_error_groups($1::date - 1, $1::date + 1)`,
      [today],
    );
    expect(shown.map((g) => g.fingerprint)).not.toContain(devOnly);
    const group = shown.find((g) => g.fingerprint === mixed)!;
    expect(group.origins).toEqual(["user"]);
    expect(group.top_user).toBe(user);
    expect(group.first_version).toBe("fff0001");

    const all = await rows<{ fingerprint: string }>(
      `select fingerprint from public.admin_error_groups($1::date - 1, $1::date + 1, _include_dev => true)`,
      [today],
    );
    expect(all.map((g) => g.fingerprint)).toContain(devOnly);

    // A code search finds a development error too.
    const devCode = await one<{ code: string }>(
      `select code from public.error_events where fingerprint = $1 limit 1`,
      [devOnly],
    );
    const searched = await rows<{ fingerprint: string }>(
      `select fingerprint from public.admin_error_groups($1::date - 1, $1::date + 1, _code => $2)`,
      [today, devCode.code],
    );
    expect(searched.map((g) => g.fingerprint)).toEqual([devOnly]);

    const onlyDev = await rows<{ fingerprint: string }>(
      `select fingerprint from public.admin_error_groups($1::date - 1, $1::date + 1, _include_dev => true, _origin => 'dev')`,
      [today],
    );
    expect(onlyDev.map((g) => g.fingerprint)).toEqual(expect.arrayContaining([devOnly, mixed]));

    const byVersion = await rows<{ fingerprint: string }>(
      `select fingerprint from public.admin_error_groups('2000-01-01', '2000-01-02', _first_version => 'fff0001')`,
    );
    expect(byVersion.map((g) => g.fingerprint)).toEqual([mixed]);

    const fresh = await rows<{ version: string; groups: number }>(
      `select version, groups from public.admin_deployment_new_errors(array['fff0001', 'fff0002', 'dev'])`,
    );
    expect(fresh).toEqual([{ version: "fff0001", groups: 1 }]);

    const people = await rows<{ user_id: string; occurrences: number }>(
      `select user_id, occurrences from public.admin_error_group_people($1)`,
      [mixed],
    );
    expect(people).toEqual([{ user_id: user, occurrences: 2 }]);

    const badgeOf = async () =>
      (await one<{ n: number }>(`select public.admin_error_badge(30) as n`)).n;
    const before = await badgeOf();
    await recordError({ fingerprint: "1111222233334444", userId: tester, version: "dev" });
    expect(await badgeOf()).toBe(before);
  });

  it("is closed to clients", async () => {
    await asUser(owner);
    await expect(db.query(`select public.error_origin_of(null, 'production')`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.query(`select * from public.admin_error_group_people('0123456789abcdef')`)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("trusted devices", () => {
  async function addDevice(uid: string) {
    const { hash } = newToken();
    await asServer();
    const { id } = await one<{ id: string }>(
      `select public.admin_trusted_device_add($1, $2, 'Safari · desktop') as id`,
      [uid, hash],
    );
    return { id, hash };
  }
  async function openTrusted(uid: string, device: { id: string; hash: string }) {
    const sessionId = crypto.randomUUID();
    await asServer();
    const { r } = await one<{ r: boolean }>(
      `select public.admin_trusted_session_open($1, $2, $3, $4) as r`,
      [uid, sessionId, device.id, device.hash],
    );
    return { opened: r, sessionId };
  }

  it("are off by default: no device can be added, an aal1 session never passes", async () => {
    await asServer();
    await expect(
      db.query(`select public.admin_trusted_device_add($1, $2)`, [owner, newToken().hash]),
    ).rejects.toThrow(/trusted_devices_off/);
    await asUser(owner, "aal1");
    expect((await touch()).status).toBe("denied");
  });

  it("are switched only by the owner, with the code", async () => {
    await asUser(admin);
    await expect(db.query(`select public.admin_set_trusted_devices(true)`)).rejects.toThrow(/admin_required/);
    await asUser(owner, "aal1");
    await expect(db.query(`select public.admin_set_trusted_devices(true)`)).rejects.toThrow(/admin_required/);
    await asUser(owner);
    await db.query(`select public.admin_set_trusted_devices(true)`);
    await asServer();
    const { enabled } = await one<{ enabled: boolean }>(`select public.admin_trusted_devices_enabled() as enabled`);
    expect(enabled).toBe(true);
    // Not through the generic writer.
    await asUser(owner);
    await expect(
      db.query(`select public.admin_set_app_setting('admin_trusted_devices', '{"enabled": false}'::jsonb)`),
    ).rejects.toThrow(/unknown_setting/);
  });

  it("let a trusted aal1 session in, but not into the sensitive actions", async () => {
    const device = await addDevice(admin);
    const { opened, sessionId } = await openTrusted(admin, device);
    expect(opened).toBe(true);

    await asUser(admin, "aal1", sessionId);
    const touched = await touch();
    expect(touched.status).toBe("ok");
    expect(touched.factor).toBe("trusted");

    // A wrong token, another account's device or a session already open: nothing.
    await asServer();
    const wrong = await one<{ r: boolean }>(
      `select public.admin_trusted_session_open($1, $2, $3, $4) as r`,
      [admin, crypto.randomUUID(), device.id, newToken().hash],
    );
    expect(wrong.r).toBe(false);
    const foreign = await one<{ r: boolean }>(
      `select public.admin_trusted_session_open($1, $2, $3, $4) as r`,
      [owner, crypto.randomUUID(), device.id, device.hash],
    );
    expect(foreign.r).toBe(false);
    const again = await one<{ r: boolean }>(
      `select public.admin_trusted_session_open($1, $2, $3, $4) as r`,
      [admin, sessionId, device.id, device.hash],
    );
    expect(again.r).toBe(false);

    // An aal1 session nobody opened for a device stays out.
    await asUser(admin, "aal1", crypto.randomUUID());
    expect((await touch()).status).toBe("denied");

    // The owner on a trusted device: the Administrators section wants the code.
    const ownerDevice = await addDevice(owner);
    const ownerSession = await openTrusted(owner, ownerDevice);
    await asUser(owner, "aal1", ownerSession.sessionId);
    expect((await touch()).factor).toBe("trusted");
    await expect(db.query(`select public.admin_set_trusted_devices(false)`)).rejects.toThrow(/code_required/);
    await expect(
      db.query(`select public.admin_invite_create($1)`, [newToken().hash]),
    ).rejects.toThrow(/code_required/);
    // The same session after the code (the step-up keeps the session id).
    await asUser(owner, "aal2", ownerSession.sessionId);
    const stepped = await touch();
    expect(stepped.status).toBe("ok");
    expect(stepped.factor).toBe("totp");
  });

  it("make publishing plans and changing payouts want the code", async () => {
    await asServer();
    // The draft there is (step 22.5 prepared one), or a new one.
    const draft = await rows<{ id: string }>(
      `select id from public.plan_catalog_versions where status = 'draft' limit 1`,
    );
    const id =
      draft[0]?.id ??
      (
        await one<{ id: string }>(
          `insert into public.plan_catalog_versions (status, payload)
           select 'draft', payload from public.plan_catalog_versions where status = 'published' limit 1
           returning id`,
        )
      ).id;
    await setClaims(owner, "aal1");
    await expect(
      db.query(`update public.plan_catalog_versions set status = 'published' where id = $1`, [id]),
    ).rejects.toThrow(/code_required/);
    await asServer();
    const triggers = await rows<{ tgname: string }>(
      `select tgname from pg_trigger where tgname in ('plan_catalog_versions_publish_code', 'partner_payouts_status_code') order by 1`,
    );
    expect(triggers.map((t) => t.tgname)).toEqual([
      "partner_payouts_status_code",
      "plan_catalog_versions_publish_code",
    ]);
  });

  it("are revoked by their owner, by the owner, and all at once when switched off", async () => {
    const device = await addDevice(admin);
    const { sessionId } = await openTrusted(admin, device);
    const other = await addDevice(admin);

    // An admin removes their own device; its session stops at once.
    await asUser(admin, "aal1", sessionId);
    const { r } = await one<{ r: boolean }>(`select public.admin_trusted_device_revoke($1) as r`, [device.id]);
    expect(r).toBe(true);
    expect((await touch()).status).toBe("denied");

    // Someone else's device only the owner removes.
    const ownDevice = await addDevice(admin);
    const own = await openTrusted(admin, ownDevice);
    const ownerDevice = await addDevice(owner);
    await asUser(admin, "aal1", own.sessionId);
    await expect(
      db.query(`select public.admin_trusted_device_revoke($1)`, [ownerDevice.id]),
    ).rejects.toThrow(/admin_required/);
    await asUser(owner);
    await db.query(`select public.admin_trusted_device_revoke($1)`, [other.id]);

    // An expired device stops the session too.
    await asServer();
    await db.query(
      `update public.admin_trusted_devices set created_at = now() - interval '8 days', expires_at = now() - interval '1 day' where id = $1`,
      [ownDevice.id],
    );
    await asUser(admin, "aal1", own.sessionId);
    expect((await touch()).status).toBe("denied");

    // Off revokes everything.
    await asUser(owner);
    await db.query(`select public.admin_set_trusted_devices(false)`);
    await asServer();
    const live = await one<{ n: number }>(
      `select count(*)::int as n from public.admin_trusted_devices where revoked_at is null`,
    );
    expect(live.n).toBe(0);
    const audit = await one<{ n: number }>(
      `select count(*)::int as n from public.admin_audit where target in ('security.trusted_devices', 'settings.admin_trusted_devices')`,
    );
    expect(audit.n).toBeGreaterThan(3);
  });

  it("go with the role: a removed admin invited back has no trusted browser left (K32)", async () => {
    await asUser(owner);
    await db.query(`select public.admin_set_trusted_devices(true)`);
    const device = await addDevice(admin);
    await asUser(owner);
    await db.query(`select public.admin_remove($1)`, [admin]);
    await asServer();
    await db.query(`insert into public.user_roles (user_id, role, level) values ($1, 'admin', 'full')`, [admin]);
    const { revoked } = await one<{ revoked: boolean }>(
      `select revoked_at is not null as revoked from public.admin_trusted_devices where id = $1`,
      [device.id],
    );
    expect(revoked).toBe(true);
    const { opened } = await openTrusted(admin, device);
    expect(opened).toBe(false);
  });

  it("are closed to clients", async () => {
    await asUser(owner);
    await expect(db.query(`select 1 from public.admin_trusted_devices limit 1`)).rejects.toThrow(/permission denied/);
    await expect(
      db.query(`select public.admin_trusted_device_add($1, $2)`, [owner, newToken().hash]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.query(`select public.admin_trusted_session_open($1, $2, $3, $4)`, [
        owner,
        crypto.randomUUID(),
        crypto.randomUUID(),
        newToken().hash,
      ]),
    ).rejects.toThrow(/permission denied/);
  });
});

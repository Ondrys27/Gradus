// @vitest-environment node
//
// E-mails of generated contacts found on the company's website (31.3) on the
// real migrations (PGlite): only the server says an address came from the web
// (contacts_email_source_guard), the queue is read by whoever sees the
// contacts and written only by contact_email_lookups_enqueue() (rights, the
// plan's monthly limit, read-only mode) and the server's claim, which takes
// one job per host, skips a host that must wait and frees a stuck job.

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
let owner: string;
let editor: string; // contacts: view + update in owner's space
let viewer: string; // contacts: view only
let generator: string; // contacts: view + generate
let stranger: string;

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function asUser(uid: string, space?: string) {
  const headers = JSON.stringify(space ? { "x-gradus-space": space } : {});
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.headers', $1, false)`, [headers]);
  await db.exec(`set role authenticated`);
}
async function asServer() {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.headers', '', false);`,
  );
}
async function as<T>(uid: string, run: () => Promise<T>, space?: string): Promise<T> {
  await asUser(uid, space);
  try {
    return await run();
  } finally {
    await asServer();
  }
}
async function fails(uid: string, sql: string, params?: unknown[]): Promise<string> {
  return as(uid, () =>
    db.query(sql, params as never).then(
      () => "ok",
      (error: { message?: string; code?: string }) => error.message ?? error.code ?? "error",
    ),
  );
}
async function createAuthUser() {
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email) values ($1) returning id`,
    [`${crypto.randomUUID()}@example.com`],
  );
  await db.query(`select initialize_user($1, 'cs')`, [id]);
  return id;
}
async function hire(space: string, account: string, rights: Array<[string, string]>) {
  const { id } = await one<{ id: string }>(
    `insert into workers (owner_id, user_id, name, status) values ($1, $2, 'Member', 'active') returning id`,
    [space, account],
  );
  for (const [section, action] of rights) {
    await db.query(
      `insert into worker_permission_grants (owner_id, worker_id, section, action, allowed)
       values ($1, $2, $3, $4, true)
       on conflict (worker_id, section, action) do update set allowed = true`,
      [space, id, section, action],
    );
  }
  return id;
}
/** A contact of the space, made by the server (no guard), with a website and no e-mail by default. */
async function contact(
  space: string,
  values: { website?: string | null; email?: string | null; demo?: boolean } = {},
) {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into contacts (user_id, company_name, website, email, is_demo)
     values ($1, 'Firma', $2, $3, $4) returning id`,
    [
      space,
      values.website === undefined
        ? `https://${crypto.randomUUID().slice(0, 8)}.cz/`
        : values.website,
      values.email ?? null,
      values.demo ?? false,
    ],
  );
  return id;
}
type Enqueued = { batch_id: string; queued: number; skipped: number; limited: number };
function enqueue(uid: string, space: string, ids: string[], origin = "manual") {
  return as(uid, () =>
    one<Enqueued>(`select * from contact_email_lookups_enqueue($1, $2::uuid[], $3)`, [
      space,
      ids,
      origin,
    ]),
  );
}

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await createAuthUser(); // the very first account owns the application
  owner = await createAuthUser();
  editor = await createAuthUser();
  viewer = await createAuthUser();
  generator = await createAuthUser();
  stranger = await createAuthUser();
  await asServer();
  await hire(owner, editor, [
    ["contacts", "view"],
    ["contacts", "update"],
  ]);
  await hire(owner, viewer, [["contacts", "view"]]);
  await hire(owner, generator, [
    ["contacts", "view"],
    ["contacts", "generate"],
  ]);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("the provenance of a contact's e-mail", () => {
  it("is the server's to set; a client can neither set nor keep it on a changed address", async () => {
    // A client inserting "from the web" gets a plain address.
    const inserted = await as(owner, () =>
      one<{ id: string; email_source: string | null; email_confidence: string | null }>(
        `insert into contacts (user_id, company_name, email, email_source, email_source_url, email_confidence)
         values ($1, 'Klient', 'a@firma.cz', 'web', 'https://firma.cz/', 'high')
         returning id, email_source, email_confidence`,
        [owner],
      ),
    );
    expect(inserted).toMatchObject({ email_source: null, email_confidence: null });

    // The server records it.
    const id = await contact(owner);
    await db.query(
      `update contacts set email = 'info@firma.cz', email_source = 'web',
         email_source_url = 'https://firma.cz/kontakt', email_confidence = 'high',
         email_extra = '{jana@firma.cz}' where id = $1`,
      [id],
    );
    // A client edit of something else keeps it; tampering with it does nothing.
    await as(owner, () =>
      db.query(
        `update contacts set notes = 'x', email_source = null, email_confidence = 'low' where id = $1`,
        [id],
      ),
    );
    expect(
      await one(`select email_source, email_confidence, email_extra from contacts where id = $1`, [
        id,
      ]),
    ).toEqual({ email_source: "web", email_confidence: "high", email_extra: ["jana@firma.cz"] });
    // The list view has it for the label.
    expect(
      await as(owner, () => one(`select email_source from contact_list where id = $1`, [id])),
    ).toEqual({ email_source: "web" });
    // An address typed by hand is the user's, not the web's.
    await as(owner, () =>
      db.query(`update contacts set email = 'jiny@firma.cz' where id = $1`, [id]),
    );
    expect(
      await one(
        `select email_source, email_source_url, email_confidence from contacts where id = $1`,
        [id],
      ),
    ).toEqual({ email_source: null, email_source_url: null, email_confidence: null });
  });

  it("checks the shape of the columns", async () => {
    const id = await contact(owner);
    await expect(
      db.query(`update contacts set email_source = 'google' where id = $1`, [id]),
    ).rejects.toThrow(/check/);
    await expect(
      db.query(`update contacts set email_source_url = 'javascript:alert(1)' where id = $1`, [id]),
    ).rejects.toThrow(/check/);
    await expect(
      db.query(`update contacts set email_extra = $2 where id = $1`, [
        id,
        Array.from({ length: 11 }, (_, i) => `a${i}@firma.cz`),
      ]),
    ).rejects.toThrow(/check/);
  });
});

describe("contact_email_lookups_enqueue", () => {
  it("queues contacts with a website and no e-mail, once", async () => {
    const good = await contact(owner);
    const withEmail = await contact(owner, { email: "x@firma.cz" });
    const noSite = await contact(owner, { website: null });
    const sample = await contact(owner, { demo: true });
    const foreign = await contact(stranger);
    const first = await enqueue(owner, owner, [good, withEmail, noSite, sample, foreign]);
    expect(first).toMatchObject({ queued: 1, skipped: 4, limited: 0 });
    // Already waiting: not twice.
    expect(await enqueue(owner, owner, [good])).toMatchObject({ queued: 0, skipped: 1 });
    await asServer();
    const job = await one<{ host: string; status: string; requested_by: string; origin: string }>(
      `select host, status, requested_by, origin from contact_email_lookups where contact_id = $1`,
      [good],
    );
    expect(job).toMatchObject({ status: "queued", requested_by: owner, origin: "manual" });
    expect(job.host).toMatch(/^[0-9a-f]{8}\.cz$/);
  });

  it("follows the rights of the space of the contacts", async () => {
    const id = await contact(owner);
    expect(
      await fails(
        stranger,
        `select * from contact_email_lookups_enqueue($1, $2::uuid[], 'manual')`,
        [owner, [id]],
      ),
    ).toMatch(/not_allowed/);
    expect(
      await fails(viewer, `select * from contact_email_lookups_enqueue($1, $2::uuid[], 'manual')`, [
        owner,
        [id],
      ]),
    ).toMatch(/not_allowed/);
    // Generating is enough only for a generation.
    expect(
      await fails(
        generator,
        `select * from contact_email_lookups_enqueue($1, $2::uuid[], 'bulk')`,
        [owner, [id]],
      ),
    ).toMatch(/not_allowed/);
    expect(await enqueue(generator, owner, [id], "generate")).toMatchObject({ queued: 1 });
    const other = await contact(owner);
    expect(await enqueue(editor, owner, [other], "bulk")).toMatchObject({ queued: 1 });
    expect(
      await fails(owner, `select * from contact_email_lookups_enqueue($1, $2::uuid[], 'robot')`, [
        owner,
        [id],
      ]),
    ).toMatch(/invalid_origin/);
  });

  it("is the only way in: a client writes nothing to the queue or the hosts", async () => {
    const id = await contact(owner);
    expect(
      await fails(
        owner,
        `insert into contact_email_lookups (user_id, contact_id, batch_id, origin, website, host)
         values ($1, $2, gen_random_uuid(), 'manual', 'https://x.cz', 'x.cz')`,
        [owner, id],
      ),
    ).toMatch(/permission denied/);
    expect(await fails(owner, `update contact_email_lookups set status = 'found'`)).toMatch(
      /permission denied/,
    );
    expect(await fails(owner, `delete from contact_email_lookups`)).toMatch(/permission denied/);
    expect(await fails(owner, `select * from contact_email_hosts`)).toMatch(/permission denied/);
    expect(await fails(owner, `select * from contact_email_lookups_claim(null, 5)`)).toMatch(
      /permission denied/,
    );
  });

  it("is read by whoever sees the contacts, nobody else", async () => {
    const id = await contact(owner);
    await enqueue(owner, owner, [id]);
    const count = (uid: string) =>
      as(uid, () =>
        one<{ n: number }>(
          `select count(*)::int as n from contact_email_lookups where contact_id = $1`,
          [id],
        ),
      );
    expect(await count(owner)).toEqual({ n: 1 });
    expect(await count(viewer)).toEqual({ n: 1 });
    expect(await count(stranger)).toEqual({ n: 0 });
    const progress = (uid: string) =>
      as(uid, () =>
        one<{ total: number; done: number }>(`select * from contact_email_lookup_progress($1)`, [
          owner,
        ]),
      );
    expect((await progress(owner)).total).toBeGreaterThan(0);
    expect(await progress(stranger)).toMatchObject({ total: 0, done: 0 });
  });

  it("stops at the plan's monthly limit", async () => {
    const space = await createAuthUser();
    await asServer();
    const { plan_key } = await one<{ plan_key: string }>(
      `select plan_key from subscriptions where user_id = $1`,
      [space],
    );
    await db.query(`update plans set email_lookups_limit = 2 where key = $1`, [plan_key]);
    try {
      const a = await contact(space);
      const b = await contact(space);
      const c = await contact(space);
      expect(await enqueue(space, space, [a, b, c])).toMatchObject({ queued: 2, limited: 1 });
      const d = await contact(space);
      expect(await enqueue(space, space, [d])).toMatchObject({ queued: 0, limited: 1 });
    } finally {
      await asServer();
      await db.query(`update plans set email_lookups_limit = null where key = $1`, [plan_key]);
    }
  });

  it("refuses a company in read-only mode", async () => {
    const space = await createAuthUser();
    const id = await contact(space);
    await asServer();
    await db.query(
      `update subscriptions set status = 'trialing', trial_ends_at = now() - interval '1 day',
         current_period_end = now() - interval '1 day' where user_id = $1`,
      [space],
    );
    expect(
      await fails(space, `select * from contact_email_lookups_enqueue($1, $2::uuid[], 'manual')`, [
        space,
        [id],
      ]),
    ).toMatch(/read_only/);
  });
});

describe("the plan catalog", () => {
  it("takes email_lookups as an optional count", async () => {
    await asServer();
    const { payload } = await one<{
      payload: Array<{ key: string; limits: Record<string, unknown> }>;
    }>(`select payload from plan_catalog_versions where status = 'published'`);
    const valid = async (value: unknown) =>
      (
        await one<{ ok: boolean }>(`select valid_plan_catalog($1::jsonb) as ok`, [
          JSON.stringify(
            payload.map((plan) => ({ ...plan, limits: { ...plan.limits, email_lookups: value } })),
          ),
        ])
      ).ok;
    expect(await valid(null)).toBe(true);
    expect(await valid(500)).toBe(true);
    expect(await valid(-1)).toBe(false);
    expect(await valid("many")).toBe(false);
    expect(
      (
        await one<{ ok: boolean }>(`select valid_plan_catalog($1::jsonb) as ok`, [
          JSON.stringify(payload),
        ])
      ).ok,
    ).toBe(true);
  });
});

describe("contact_email_lookups_claim", () => {
  it("takes one job per host, none of a host that is asked or must wait, and frees stuck ones", async () => {
    const space = await createAuthUser();
    const ids = [
      await contact(space, { website: "https://www.same-host.cz/" }),
      await contact(space, { website: "http://same-host.cz/kontakt" }),
      await contact(space, { website: "https://other-host.cz" }),
      await contact(space, { website: "https://waiting-host.cz" }),
    ];
    await enqueue(space, space, ids);
    await asServer();
    await db.query(
      `insert into contact_email_hosts (host, next_at) values ('waiting-host.cz', now() + interval '1 hour')`,
    );
    const first = await rows<{ host: string; status: string; attempts: number }>(
      `select host, status, attempts from contact_email_lookups_claim($1, 10) order by host`,
      [space],
    );
    expect(first).toEqual([
      { host: "other-host.cz", status: "running", attempts: 1 },
      { host: "same-host.cz", status: "running", attempts: 1 },
    ]);
    // The same host waits while it is being asked.
    expect(await rows(`select * from contact_email_lookups_claim($1, 10)`, [space])).toEqual([]);

    // A job left running (its function died) goes back; after three attempts it fails.
    await db.query(
      `update contact_email_lookups set started_at = now() - interval '10 minutes'
       where user_id = $1 and status = 'running' and host = 'other-host.cz'`,
      [space],
    );
    await db.query(
      `update contact_email_lookups set started_at = now() - interval '10 minutes', attempts = 3
       where user_id = $1 and status = 'running' and host = 'same-host.cz'`,
      [space],
    );
    const again = await rows<{ host: string; attempts: number }>(
      `select host, attempts from contact_email_lookups_claim($1, 10) order by host`,
      [space],
    );
    expect(again).toEqual([
      { host: "other-host.cz", attempts: 2 },
      { host: "same-host.cz", attempts: 1 },
    ]);
    expect(
      await rows(
        `select status, reason from contact_email_lookups where user_id = $1 and status = 'failed'`,
        [space],
      ),
    ).toEqual([{ status: "failed", reason: "stuck" }]);
    // Another space's claim never takes these.
    expect(await rows(`select * from contact_email_lookups_claim($1, 10)`, [owner])).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ user_id: space })]),
    );
  });

  it("knows the host of a website", async () => {
    await asServer();
    const host = async (value: string | null) =>
      (await one<{ h: string | null }>(`select contact_email_host($1) as h`, [value])).h;
    expect(await host("https://WWW.Firma.cz:443/kontakt?x=1")).toBe("firma.cz");
    expect(await host("firma.cz")).toBe("firma.cz");
    expect(await host("   ")).toBeNull();
    expect(await host(null)).toBeNull();
  });
});

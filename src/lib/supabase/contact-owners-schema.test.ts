// @vitest-environment node
//
// The owner of a contact and the people it is given to (step 36.1) in the
// real migrations on PGlite: the older contacts get their maker (or the
// owner of the space) as owner; a worker without the new choice sees exactly
// what they saw; with "only their own" a worker sees their own, the given and
// those on their deals, also through search, history, deals and the trash;
// only the owner gives contacts, changes owners and gets the batch into one
// notification; the top-up keeps a worker at N; the import places, skips
// duplicates and names the owner and the people.

import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGLITE_EXTENSIONS } from "./pglite-extensions";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../../supabase/migrations");
const OWNERS = "20270104090000_contact_owners.sql";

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
let caller: string;
let plain: string;
let callerWorker: string;
let plainWorker: string;
let leaverAccount: string;
const tables: Record<string, string> = {};
const legacy: Record<string, string> = {};

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function as<T>(uid: string, run: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.headers', $1, false)`, [
    JSON.stringify({ "x-gradus-space": owner }),
  ]);
  await db.exec(`set role authenticated`);
  try {
    return await run();
  } finally {
    await db.exec(
      `reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.headers', '', false);`,
    );
  }
}
async function attempt(uid: string, sql: string, params?: unknown[]): Promise<string> {
  return as(uid, () =>
    db.query(sql, params as never).then(
      () => "ok",
      (error: Error) => error.message,
    ),
  );
}
async function createAuthUser() {
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, '{"locale":"cs"}') returning id`,
    [`${crypto.randomUUID()}@example.com`],
  );
  return id;
}
async function addWorker(account: string, actions: Record<string, string[]>) {
  const { id } = await one<{ id: string }>(
    `insert into workers (owner_id, user_id, name, status) values ($1, $2, 'W', 'active') returning id`,
    [owner, account],
  );
  await as(owner, () =>
    db.query(
      `insert into worker_permission_grants (owner_id, worker_id, section, action, allowed)
       select $1, $2, c.section, c.action, coalesce((($3::jsonb) -> c.section) ? c.action, false)
       from permission_catalog() c
       on conflict (worker_id, section, action) do update set allowed = excluded.allowed`,
      [owner, id, JSON.stringify(actions)],
    ),
  );
  return id;
}
/** A contact of the owner (made by the server, so its owner is the owner of the space). */
async function addContact(name: string, table = "unreached", extra: { phone?: string } = {}) {
  const { id } = await one<{ id: string }>(
    `insert into contacts (user_id, company_name, phone) values ($1, $2, $3) returning id`,
    [owner, name, extra.phone ?? `+420777${Math.floor(100000 + Math.random() * 899999)}`],
  );
  if (table !== "unreached") {
    await db.query(`update contact_table_entries set table_id = $2 where contact_id = $1`, [
      id,
      tables[table],
    ]);
  }
  return id;
}
async function setOwn(worker: string, own: boolean, extra: Record<string, unknown> = {}) {
  await as(owner, () =>
    db.query(
      `insert into worker_data_scopes (worker_id, owner_id, contacts_own, refill_table, refill_target)
       values ($1, $2, $3, $4, $5)
       on conflict (worker_id) do update set contacts_own = excluded.contacts_own,
         refill_table = excluded.refill_table, refill_target = excluded.refill_target`,
      [worker, owner, own, extra.refill_table ?? null, extra.refill_target ?? null],
    ),
  );
}
async function seenBy(uid: string, ids: string[]) {
  const seen = await as(uid, () =>
    rows<{ id: string }>(`select id from contacts where id = any ($1)`, [ids]),
  );
  return seen.map((r) => r.id).sort();
}

const contactRights = ["view", "create", "update", "delete", "export", "generate"];

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (file === OWNERS) {
      // The contacts the backfill finds: made by the owner, by a worker who
      // still works there, by one who left, and by the server.
      await createAuthUser();
      owner = await createAuthUser();
      const maker = await createAuthUser();
      leaverAccount = await createAuthUser();
      await addWorker(maker, { contacts: contactRights });
      const leaver = await addWorker(leaverAccount, { contacts: contactRights });
      const made = async (name: string, by: string | null) =>
        (
          await one<{ id: string }>(
            `insert into contacts (user_id, company_name, created_by) values ($1, $2, $3) returning id`,
            [owner, name, by],
          )
        ).id;
      legacy.byOwner = await made("Legacy owner", owner);
      legacy.byWorker = await made("Legacy worker", maker);
      legacy.byLeaver = await made("Legacy leaver", leaverAccount);
      legacy.byServer = await made("Legacy server", null);
      legacy.maker = maker;
      await db.query(`update workers set status = 'inactive' where id = $1`, [leaver]);
    }
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  caller = await createAuthUser();
  plain = await createAuthUser();
  callerWorker = await addWorker(caller, {
    cold_calling: ["view", "call"],
    contacts: contactRights,
    pipeline: ["view", "view_all", "see_amounts", "create", "update", "change_stage", "delete"],
    tasks: ["view", "view_all"],
  });
  plainWorker = await addWorker(plain, {
    cold_calling: ["view", "call"],
    contacts: contactRights,
    pipeline: ["view", "view_all"],
  });
  for (const row of await rows<{ id: string; system_key: string }>(
    `select id, system_key from contact_tables where user_id = $1 and system_key is not null`,
    [owner],
  )) {
    tables[row.system_key] = row.id;
  }
}, 180_000);

afterAll(async () => {
  await db?.close();
});

describe("the owner of the contacts made before 36.1", () => {
  it("is their maker while they work there, else the owner of the space", async () => {
    const owners = await rows<{ id: string; owner_id: string }>(
      `select id, owner_id from contacts where id = any ($1)`,
      [Object.values(legacy)],
    );
    const of = (id: string) => owners.find((row) => row.id === id)?.owner_id;
    expect(of(legacy.byOwner!)).toBe(owner);
    expect(of(legacy.byWorker!)).toBe(legacy.maker);
    expect(of(legacy.byLeaver!)).toBe(owner);
    expect(of(legacy.byServer!)).toBe(owner);
  });
});

describe("a worker without the new choice", () => {
  it("sees every contact as before, and the default is all", async () => {
    const a = await addContact("Own Default A");
    const b = await addContact("Own Default B", "no_answer");
    expect(await seenBy(plain, [a, b])).toEqual([a, b].sort());
    const scope = await rows(`select contacts_own from worker_data_scopes where worker_id = $1`, [
      plainWorker,
    ]);
    expect(scope).toEqual([]);
  });
});

describe("only their own contacts", () => {
  it("shows own, given and deal contacts, and hides the rest everywhere", async () => {
    await setOwn(callerWorker, true);
    const given = await addContact("Own Firma Přidělená");
    const foreign = await addContact("Own Firma Cizí");
    const onDeal = await addContact("Own Firma Na Obchodu");
    const mine = await as(caller, () =>
      one<{ id: string; owner_id: string }>(
        `insert into contacts (user_id, company_name) values ($1, 'Own Firma Moje') returning id, owner_id`,
        [owner],
      ),
    );
    // A worker's new contact is theirs, even when they name someone else.
    expect(mine.owner_id).toBe(caller);
    await as(owner, () =>
      db.query(`select contacts_assign($1, $2, $3)`, [owner, [given], [caller]]),
    );
    const stage = await one<{ id: string }>(
      `select id from pipeline_stages where user_id = $1 order by position limit 1`,
      [owner],
    );
    const theirDeal = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title, contact_id) values ($1, $2, 'Own deal theirs', $3) returning id`,
      [owner, stage.id, onDeal],
    );
    await db.query(`insert into deal_assignees (deal_id, assignee_id, user_id) values ($1, $2, $3)`, [
      theirDeal.id,
      caller,
      owner,
    ]);
    const foreignDeal = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title, contact_id) values ($1, $2, 'Own deal foreign', $3) returning id`,
      [owner, stage.id, foreign],
    );
    const plainDeal = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title) values ($1, $2, 'Own deal empty') returning id`,
      [owner, stage.id],
    );
    await db.query(
      `insert into contact_activities (user_id, contact_id, type, content) values ($1, $2, 'note', 'x'), ($1, $3, 'note', 'y')`,
      [owner, given, foreign],
    );

    const all = [given, foreign, onDeal, mine.id];
    expect(await seenBy(caller, all)).toEqual([given, onDeal, mine.id].sort());
    // The owner of the company sees everything, a worker with "all" too.
    expect(await seenBy(owner, all)).toEqual([...all].sort());
    expect(await seenBy(plain, all)).toEqual([...all].sort());

    const entries = await as(caller, () =>
      rows<{ contact_id: string }>(
        `select contact_id from contact_table_entries where contact_id = any ($1)`,
        [all],
      ),
    );
    expect(entries.map((r) => r.contact_id).sort()).toEqual([given, onDeal, mine.id].sort());
    const history = await as(caller, () =>
      rows<{ contact_id: string }>(
        `select contact_id from contact_activities where contact_id = any ($1)`,
        [[given, foreign]],
      ),
    );
    expect(history.map((r) => r.contact_id)).toEqual([given]);
    const found = await as(caller, () =>
      rows<{ id: string }>(`select id from global_search('Own Firma') where kind = 'contact'`),
    );
    expect(found.map((r) => r.id).sort()).toEqual([given, onDeal, mine.id].sort());

    const deals = await as(caller, () =>
      rows<{ id: string }>(`select id from deals where id = any ($1)`, [
        [theirDeal.id, foreignDeal.id, plainDeal.id],
      ]),
    );
    expect(deals.map((r) => r.id).sort()).toEqual([theirDeal.id, plainDeal.id].sort());
    const plainDeals = await as(plain, () =>
      rows<{ id: string }>(`select id from deals where id = any ($1)`, [
        [theirDeal.id, foreignDeal.id, plainDeal.id],
      ]),
    );
    expect(plainDeals).toHaveLength(3);

    const trash = await as(caller, () =>
      one<{ contact: boolean; deal: boolean }>(
        `select public.contact_is_mine($1) as contact, public.deal_contacts_mine($2, null) as deal`,
        [foreign, foreignDeal.id],
      ),
    );
    expect(trash).toEqual({ contact: false, deal: false });
    // Deleting someone else's contact finds nothing to delete.
    await as(caller, () => db.query(`delete from contacts where id = $1`, [foreign]));
    expect(await seenBy(owner, [foreign])).toEqual([foreign]);

    // Back to all: everything again.
    await setOwn(callerWorker, false);
    expect(await seenBy(caller, all)).toEqual([...all].sort());
  });

  it("keeps someone else's contact out of moves, deal links and e-mail lookups (K36)", async () => {
    await setOwn(callerWorker, true);
    const foreign = await addContact("Own Reach Cizí");
    const mine = await as(caller, () =>
      one<{ id: string }>(
        `insert into contacts (user_id, company_name) values ($1, 'Own Reach Moje') returning id`,
        [owner],
      ),
    );
    await db.query(`update contacts set website = 'https://example.com' where id = any ($1)`, [
      [foreign, mine.id],
    ]);
    const stage = await one<{ id: string }>(
      `select id from pipeline_stages where user_id = $1 order by position limit 1`,
      [owner],
    );
    const foreignDeal = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title, contact_id) values ($1, $2, 'Own reach foreign', $3) returning id`,
      [owner, stage.id, foreign],
    );

    // A move of a contact they do not see, by its id.
    expect(
      await attempt(caller, `select move_contact($1, $2, '{}'::jsonb)`, [foreign, tables.no_answer]),
    ).toContain("contact_scope_denied");
    expect(
      await attempt(caller, `select move_contact($1, $2, '{}'::jsonb)`, [mine.id, tables.no_answer]),
    ).toBe("ok");

    // Deal links of someone else's contact are hidden, and cannot be made.
    const links = await as(caller, () =>
      rows(`select contact_id from deal_contacts where deal_id = $1`, [foreignDeal.id]),
    );
    expect(links).toEqual([]);
    const theirDeal = await as(caller, () =>
      one<{ id: string }>(
        `insert into deals (user_id, stage_id, title, contact_id) values ($1, $2, 'Own reach theirs', $3) returning id`,
        [owner, stage.id, mine.id],
      ),
    );
    expect(
      await attempt(
        caller,
        `insert into deal_contacts (user_id, deal_id, contact_id) values ($1, $2, $3)`,
        [owner, theirDeal.id, foreign],
      ),
    ).toContain("row-level security");
    expect(
      await attempt(caller, `update deals set contact_id = $2 where id = $1`, [theirDeal.id, foreign]),
    ).toContain("row-level security");
    expect(
      await attempt(
        caller,
        `insert into deals (user_id, stage_id, title, contact_id) values ($1, $2, 'Own reach steal', $3)`,
        [owner, stage.id, foreign],
      ),
    ).toContain("row-level security");
    expect(await seenBy(caller, [foreign])).toEqual([]);
    // A worker with all contacts still sees the links.
    const plainLinks = await as(plain, () =>
      rows(`select contact_id from deal_contacts where deal_id = $1`, [foreignDeal.id]),
    );
    expect(plainLinks).toEqual([{ contact_id: foreign }]);

    // E-mail lookups: only their own contact is queued and visible.
    const queued = await as(caller, () =>
      one<{ queued: number }>(
        `select queued from contact_email_lookups_enqueue($1, $2, 'manual')`,
        [owner, [foreign, mine.id]],
      ),
    );
    expect(queued.queued).toBe(1);
    await db.query(
      `insert into contact_email_lookups (user_id, contact_id, batch_id, origin, website, host)
       values ($1, $2, gen_random_uuid(), 'manual', 'https://example.com', 'example.com')`,
      [owner, foreign],
    );
    const lookups = await as(caller, () =>
      rows<{ contact_id: string }>(
        `select contact_id from contact_email_lookups where contact_id = any ($1)`,
        [[foreign, mine.id]],
      ),
    );
    expect(lookups.map((r) => r.contact_id)).toEqual([mine.id]);
    const plainLookups = await as(plain, () =>
      rows(`select contact_id from contact_email_lookups where contact_id = any ($1)`, [
        [foreign, mine.id],
      ]),
    );
    expect(plainLookups).toHaveLength(2);

    await setOwn(callerWorker, false);
  });

  it("lets only the owner of the space change owners and give contacts", async () => {
    const contact = await addContact("Own Guard");
    expect(
      await attempt(caller, `update contacts set owner_id = $2 where id = $1 returning id`, [contact, caller]),
    ).toContain("contact_owner_denied");
    expect(await attempt(caller, `select contacts_assign($1, $2, $3)`, [owner, [contact], [caller]])).toContain(
      "contact_assign_denied",
    );
    expect(await attempt(caller, `insert into contact_assignees (contact_id, assignee_id, user_id) values ($1, $2, $3)`, [contact, caller, owner])).toContain(
      "permission denied",
    );
    const stranger = await createAuthUser();
    expect(
      await attempt(owner, `select contacts_set_owner($1, $2, $3)`, [owner, [contact], stranger]),
    ).toContain("contact_person_not_member");
    expect(
      await attempt(owner, `select contacts_set_owner($1, $2, $3)`, [owner, [contact], plain]),
    ).toBe("ok");
    expect((await one<{ owner_id: string }>(`select owner_id from contacts where id = $1`, [contact])).owner_id).toBe(plain);
    // The stranger sees no assignment of the company.
    await as(owner, () => db.query(`select contacts_assign($1, $2, $3)`, [owner, [contact], [plain]]));
    const theirs = await as(stranger, () => rows(`select * from contact_assignees where contact_id = $1`, [contact]));
    expect(theirs).toEqual([]);
    const removed = await as(owner, () =>
      one<{ n: number }>(`select contacts_unassign($1, $2, null) as n`, [owner, [contact]]),
    );
    expect(removed.n).toBe(1);
  });

  it("gives the next unclaimed contacts of a table with one notification per batch", async () => {
    const table = await one<{ id: string }>(
      `insert into contact_tables (user_id, name, position) values ($1, 'Own Batch', 30) returning id`,
      [owner],
    );
    tables.batch = table.id;
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) ids.push(await addContact(`Own Batch ${i}`, "batch"));
    // One of them is someone's already.
    await as(owner, () => db.query(`select contacts_assign($1, $2, $3)`, [owner, [ids[0]], [plain]]));
    const first = await as(owner, () =>
      one<{ n: number }>(`select contacts_assign_next($1, $2, $3, 2) as n`, [owner, caller, table.id]),
    );
    expect(first.n).toBe(2);
    const second = await as(owner, () =>
      one<{ n: number }>(`select contacts_assign_next($1, $2, $3, 2) as n`, [owner, caller, table.id]),
    );
    expect(second.n).toBe(2);
    const got = await rows<{ contact_id: string }>(
      `select contact_id from contact_assignees where assignee_id = $1 and contact_id = any ($2) order by assigned_at`,
      [caller, ids],
    );
    expect(got.map((r) => r.contact_id).sort()).toEqual(ids.slice(1, 5).sort());
    const told = await rows<{ item_count: number }>(
      `select item_count from account_notifications where user_id = $1 and kind = 'contacts_assigned' and space_id = $2`,
      [caller, owner],
    );
    expect(told).toHaveLength(1);
    expect(told[0]!.item_count).toBeGreaterThanOrEqual(4);
  });

  it("keeps a worker at N contacts of a table as they move them out", async () => {
    const table = await one<{ id: string }>(
      `insert into contact_tables (user_id, name, position) values ($1, 'Own Refill', 31) returning id`,
      [owner],
    );
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const id = await addContact(`Own Refill ${i}`);
      await db.query(`update contact_table_entries set table_id = $2 where contact_id = $1`, [id, table.id]);
      ids.push(id);
    }
    await setOwn(plainWorker, false, { refill_table: table.id, refill_target: 2 });
    const held = async () =>
      (
        await rows<{ contact_id: string }>(
          `select a.contact_id from contact_assignees a
           join contact_table_entries e on e.contact_id = a.contact_id
           where a.assignee_id = $1 and e.table_id = $2`,
          [plain, table.id],
        )
      ).map((r) => r.contact_id);
    expect(await held()).toHaveLength(2);
    const [solved] = await held();
    // The worker calls it and moves it on: the next one comes.
    await as(plain, () =>
      db.query(`select move_contact($1, $2, '{}'::jsonb)`, [solved, tables.no_answer]),
    );
    const now = await held();
    expect(now).toHaveLength(2);
    expect(now).not.toContain(solved);
    await setOwn(plainWorker, false);
  });

  it("imports with an owner, people, a table and the duplicate check", async () => {
    const existing = await addContact("Own Import Existing", "unreached", { phone: "+420601111222" });
    expect(existing).toBeTruthy();
    const result = await as(owner, () =>
      one<{ r: { created: number; duplicates: number; failed: number; errors: { row: number; code: string }[] } }>(
        `select contacts_import($1, $2::jsonb, $3, $4, $5) as r`,
        [
          owner,
          JSON.stringify([
            { company_name: "Own Import A", phone: "+420602000001", tags: ["vip"] },
            { company_name: "Own Import Dup", phone: "+420 601 111 222" },
            { first_name: "Jana", last_name: "Own", email: "jana@example.com" },
            { email: "jana@example.com", company_name: "Own Import Same mail" },
            { city: "Brno" },
          ]),
          tables.no_answer,
          plain,
          [caller],
        ],
      ),
    );
    expect(result.r.created).toBe(2);
    expect(result.r.duplicates).toBe(2);
    expect(result.r.failed).toBe(1);
    expect(result.r.errors).toEqual([{ row: 5, code: "noName" }]);
    const made = await rows<{ owner_id: string; table_id: string; source: string; tags: string[] }>(
      `select c.owner_id, e.table_id, c.source, c.tags from contacts c
       join contact_table_entries e on e.contact_id = c.id
       where c.company_name = 'Own Import A'`,
    );
    expect(made).toEqual([
      { owner_id: plain, table_id: tables.no_answer, source: "import", tags: ["vip"] },
    ]);
    const people = await rows(
      `select a.assignee_id from contact_assignees a join contacts c on c.id = a.contact_id
       where c.company_name = 'Own Import A'`,
    );
    expect(people).toEqual([{ assignee_id: caller }]);

    // A worker imports only their own, never for others.
    expect(
      await attempt(caller, `select contacts_import($1, $2::jsonb, null, $3, null)`, [
        owner,
        JSON.stringify([{ company_name: "Own Import W" }]),
        plain,
      ]),
    ).toContain("contact_assign_denied");
    const theirs = await as(caller, () =>
      one<{ r: { created: number } }>(`select contacts_import($1, $2::jsonb) as r`, [
        owner,
        JSON.stringify([{ company_name: "Own Import Worker" }]),
      ]),
    );
    expect(theirs.r.created).toBe(1);
    expect(
      (await one<{ owner_id: string }>(`select owner_id from contacts where company_name = 'Own Import Worker'`))
        .owner_id,
    ).toBe(caller);
    // Someone outside the company imports nothing.
    const stranger = await createAuthUser();
    expect(
      await attempt(stranger, `select contacts_import($1, $2::jsonb)`, [
        owner,
        JSON.stringify([{ company_name: "Own Import Stranger" }]),
      ]),
    ).toContain("contact_import_denied");
  });
});

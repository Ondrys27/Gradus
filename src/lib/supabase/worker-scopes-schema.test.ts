// @vitest-environment node
//
// Rights that are clear the first time (step 32.1) in the real migrations on
// PGlite: a worker with only some contact tables sees only their contacts
// (also through search, history and tasks), may move only into the tables
// allowed and never a contact out of sight; only some stages hide the other
// deals; a worker asks for a section and the owner opens all of it with one
// click; the one-off repair turns a section switched on without rights into
// "all" and leaves the defaults of Tasks and Company alone.

import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGLITE_EXTENSIONS } from "./pglite-extensions";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../../supabase/migrations");
const REPAIR = "20261221090100_worker_sections_all.sql";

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
let seller: string;
let stranger: string;
let legacy: string;
let callerWorker: string;
let sellerWorker: string;
let legacyWorker: string;
const tables: Record<string, string> = {};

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
/** A contact of the owner, placed by the database in Unreached, then moved by the server. */
async function addContact(name: string, table = "unreached") {
  const { id } = await one<{ id: string }>(
    `insert into contacts (user_id, company_name, phone) values ($1, $2, $3) returning id`,
    [owner, name, `+420777${Math.floor(100000 + Math.random() * 899999)}`],
  );
  if (table !== "unreached") {
    await db.query(`update contact_table_entries set table_id = $2 where contact_id = $1`, [
      id,
      tables[table],
    ]);
  }
  return id;
}
async function setScope(worker: string, scope: Record<string, string[] | null>) {
  await as(owner, () =>
    db.query(
      `insert into worker_data_scopes (worker_id, owner_id, contact_tables, move_tables, pipeline_stages)
       values ($1, $2, $3, $4, $5)
       on conflict (worker_id) do update set contact_tables = excluded.contact_tables,
         move_tables = excluded.move_tables, pipeline_stages = excluded.pipeline_stages`,
      [
        worker,
        owner,
        scope.contact_tables ?? null,
        scope.move_tables ?? null,
        scope.pipeline_stages ?? null,
      ],
    ),
  );
}
const keysOf = (ids: Iterable<string>) =>
  [...ids].map((id) => Object.entries(tables).find(([, value]) => value === id)?.[0]).sort();

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    if (file === REPAIR) {
      // The state the repair finds: a section switched on with "view" only.
      await createAuthUser();
      owner = await createAuthUser();
      legacy = await createAuthUser();
      legacyWorker = await addWorker(legacy, {
        milestones: ["view"],
        contacts: ["view", "create"],
        tasks: ["view"],
        company: ["view"],
      });
    }
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  caller = await createAuthUser();
  seller = await createAuthUser();
  stranger = await createAuthUser();
  const contactRights = ["view", "create", "update", "delete", "export", "generate"];
  callerWorker = await addWorker(caller, {
    cold_calling: ["view", "call"],
    contacts: contactRights,
    tasks: ["view"],
  });
  sellerWorker = await addWorker(seller, {
    pipeline: ["view", "view_all", "see_amounts", "create", "update", "change_stage"],
    contacts: contactRights,
  });
  for (const row of await rows<{ id: string; system_key: string }>(
    `select id, system_key from contact_tables where user_id = $1 and system_key is not null`,
    [owner],
  )) {
    tables[row.system_key] = row.id;
  }
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("the one-off repair of 32.1", () => {
  it("turns a section switched on with nothing but view into all of it", async () => {
    const granted = await rows<{ section: string; action: string }>(
      `select section, action from worker_permission_grants
       where worker_id = $1 and allowed order by section, action`,
      [legacyWorker],
    );
    const of = (section: string) =>
      granted.filter((row) => row.section === section).map((row) => row.action);
    expect(of("milestones").sort()).toEqual(["update", "view"]);
    // A section with a right besides view was chosen that way: it stays.
    expect(of("contacts").sort()).toEqual(["create", "view"]);
    // Tasks (their own) and Company (their branch) are the defaults with view alone.
    expect(of("tasks")).toEqual(["view"]);
    expect(of("company")).toEqual(["view"]);
    // The older coarse rights follow: milestones can be changed now.
    const legacyRights = await one<{ can_edit: boolean }>(
      `select can_edit from worker_permissions where worker_id = $1 and section = 'milestones'`,
      [legacyWorker],
    );
    expect(legacyRights.can_edit).toBe(true);
  });
});

describe("contact tables a worker sees", () => {
  it("shows only the contacts of the tables they see, also in search, history and tasks", async () => {
    const inside = await addContact("Scope Firma Uvnitř", "no_answer");
    const outside = await addContact("Scope Firma Venku", "failed");
    await setScope(callerWorker, {
      contact_tables: [tables.unreached!, tables.no_answer!, tables.follow_up!],
    });
    await db.query(
      `insert into contact_activities (user_id, contact_id, type, content) values ($1, $2, 'note', 'x'), ($1, $3, 'note', 'y')`,
      [owner, inside, outside],
    );
    await db.query(
      `insert into crm_tasks (user_id, title, due_at, contact_id, assignee_id, created_by)
       values ($1, 'Scope task venku', now(), $2, $1, $1)`,
      [owner, outside],
    );

    const seen = await as(caller, () =>
      rows<{ id: string }>(`select id from contacts where id = any ($1)`, [[inside, outside]]),
    );
    expect(seen.map((r) => r.id)).toEqual([inside]);
    const owners = await as(owner, () =>
      rows<{ id: string }>(`select id from contacts where id = any ($1)`, [[inside, outside]]),
    );
    expect(owners).toHaveLength(2);

    const entries = await as(caller, () =>
      rows<{ contact_id: string }>(
        `select contact_id from contact_table_entries where contact_id = any ($1)`,
        [[inside, outside]],
      ),
    );
    expect(entries.map((r) => r.contact_id)).toEqual([inside]);
    const history = await as(caller, () =>
      rows<{ contact_id: string }>(
        `select contact_id from contact_activities where contact_id = any ($1)`,
        [[inside, outside]],
      ),
    );
    expect(history.map((r) => r.contact_id)).toEqual([inside]);

    const found = await as(caller, () =>
      rows<{ id: string }>(`select id from global_search('Scope Firma') where kind = 'contact'`),
    );
    expect(found.map((r) => r.id)).toEqual([inside]);

    // The owner gave themselves the task; with "tasks: all" the worker would see tasks of
    // contacts they see, never of one out of sight.
    await as(owner, () =>
      db.query(
        `update worker_permission_grants set allowed = true
         where worker_id = $1 and section = 'tasks' and action = 'view_all'`,
        [callerWorker],
      ),
    );
    const tasks = await as(caller, () =>
      rows(`select id from crm_tasks where title = 'Scope task venku'`),
    );
    expect(tasks).toHaveLength(0);
  });

  it("lists every table while moves go anywhere, else only the ones seen or moved into", async () => {
    await setScope(callerWorker, { contact_tables: [tables.unreached!] });
    const all = await as(caller, () =>
      rows<{ id: string }>(`select id from contact_tables where user_id = $1`, [owner]),
    );
    expect(all.length).toBe(Object.keys(tables).length);

    await setScope(callerWorker, {
      contact_tables: [tables.unreached!],
      move_tables: [tables.meeting_scheduled!],
    });
    const some = await as(caller, () =>
      rows<{ id: string }>(`select id from contact_tables where user_id = $1`, [owner]),
    );
    expect(keysOf(some.map((r) => r.id))).toEqual(["meeting_scheduled", "unreached"]);
    const fields = await as(caller, () =>
      rows<{ table_id: string }>(`select table_id from contact_table_fields where user_id = $1`, [
        owner,
      ]),
    );
    expect(new Set(keysOf(fields.map((r) => r.table_id)))).toEqual(
      new Set(["meeting_scheduled"]),
    );
  });

  it("moves only a contact in sight, only into the tables allowed, and then it is gone", async () => {
    // A table of the owner without questions, out of the worker's sight.
    const target = await one<{ id: string }>(
      `insert into contact_tables (user_id, name, position) values ($1, 'Scope cíl', 20) returning id`,
      [owner],
    );
    tables.scope_target = target.id;
    await setScope(callerWorker, {
      contact_tables: [tables.unreached!, tables.no_answer!],
      // Seen but not a target: moves go only where the owner said.
      move_tables: [target.id],
    });
    const lead = await addContact("Scope Přesun");
    const hidden = await addContact("Scope Schovaný", "failed");

    expect(
      await attempt(caller, `select move_contact($1, $2, '{}'::jsonb)`, [lead, tables.no_answer]),
    ).toContain("contact_move_denied");
    expect(
      await attempt(caller, `select move_contact($1, $2, '{}'::jsonb)`, [hidden, target.id]),
    ).toContain("contact_scope_denied");
    expect(
      await attempt(caller, `select move_contact($1, $2, '{}'::jsonb)`, [lead, target.id]),
    ).toBe("ok");
    const after = await as(caller, () => rows(`select id from contacts where id = $1`, [lead]));
    expect(after).toHaveLength(0);
    // The owner moves anywhere, as before.
    expect(
      await attempt(owner, `select move_contact($1, $2, '{}'::jsonb)`, [hidden, tables.no_answer]),
    ).toBe("ok");
  });

  it("returns a contact the worker just made, before the database places it", async () => {
    await setScope(callerWorker, { contact_tables: [tables.unreached!] });
    const made = await as(caller, () =>
      rows<{ id: string }>(
        `insert into contacts (user_id, company_name, created_by) values ($1, 'Scope Nový', $2) returning id`,
        [owner, caller],
      ),
    );
    expect(made).toHaveLength(1);
    // Unreached is in sight, so it stays.
    expect(
      await as(caller, () => rows(`select id from contacts where id = $1`, [made[0]!.id])),
    ).toHaveLength(1);
  });

  it("lets nobody but the owner set a scope, and the worker read only their own", async () => {
    await setScope(callerWorker, { contact_tables: [tables.unreached!] });
    expect(
      await attempt(
        caller,
        `update worker_data_scopes set contact_tables = null where worker_id = $1`,
        [callerWorker],
      ),
    ).toBe("ok");
    const still = await one<{ contact_tables: string[] | null }>(
      `select contact_tables from worker_data_scopes where worker_id = $1`,
      [callerWorker],
    );
    expect(still.contact_tables).toEqual([tables.unreached]);
    expect(
      await as(caller, () => rows(`select * from worker_data_scopes where worker_id = $1`, [callerWorker])),
    ).toHaveLength(1);
    expect(
      await as(seller, () => rows(`select * from worker_data_scopes where worker_id = $1`, [callerWorker])),
    ).toHaveLength(0);
    expect(
      await as(stranger, () => rows(`select * from worker_data_scopes`)),
    ).toHaveLength(0);
    // Tables of another space are dropped.
    const foreign = await one<{ id: string }>(
      `select id from contact_tables where user_id = $1 limit 1`,
      [stranger],
    );
    await setScope(callerWorker, { contact_tables: [tables.unreached!, foreign.id] });
    const kept = await one<{ contact_tables: string[] }>(
      `select contact_tables from worker_data_scopes where worker_id = $1`,
      [callerWorker],
    );
    expect(kept.contact_tables).toEqual([tables.unreached]);
  });
});

describe("pipeline stages a worker sees", () => {
  it("hides the deals of other stages and keeps a deal from moving out of sight", async () => {
    const stages = await rows<{ id: string; system_key: string | null }>(
      `select id, system_key from pipeline_stages where user_id = $1 order by position`,
      [owner],
    );
    const first = stages[0]!.id;
    const second = stages[1]!.id;
    const early = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title) values ($1, $2, 'Scope early') returning id`,
      [owner, first],
    );
    const later = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title) values ($1, $2, 'Scope later') returning id`,
      [owner, second],
    );
    await setScope(sellerWorker, { pipeline_stages: [first] });
    const seen = await as(seller, () =>
      rows<{ id: string }>(`select id from deals where id = any ($1)`, [[early.id, later.id]]),
    );
    expect(seen.map((r) => r.id)).toEqual([early.id]);
    const moved = await as(seller, () =>
      db
        .query(`update deals set stage_id = $2 where id = $1`, [early.id, second])
        .then(
          () => "ok",
          (error: Error) => error.message,
        ),
    );
    expect(moved).not.toBe("ok");
    const stage = await one<{ stage_id: string }>(`select stage_id from deals where id = $1`, [
      early.id,
    ]);
    expect(stage.stage_id).toBe(first);
  });

  it("shows the contact of a deal in sight even outside the tables the worker sees", async () => {
    const stage = await one<{ id: string }>(
      `select id from pipeline_stages where user_id = $1 order by position limit 1`,
      [owner],
    );
    const contact = await addContact("Scope Klient obchodu", "failed");
    await db.query(
      `insert into deals (user_id, stage_id, title, contact_id) values ($1, $2, 'Scope deal', $3)`,
      [owner, stage.id, contact],
    );
    await setScope(sellerWorker, { contact_tables: [tables.unreached!], pipeline_stages: null });
    const seen = await as(seller, () => rows(`select id from contacts where id = $1`, [contact]));
    expect(seen).toHaveLength(1);
  });
});

describe("asking for a section", () => {
  it("tells the owner once a day and opens the whole section with one click", async () => {
    expect(
      await as(caller, () =>
        one<{ asked: boolean }>(`select section_access_request('milestones') as asked`),
      ),
    ).toEqual({ asked: true });
    expect(
      await as(caller, () =>
        one<{ asked: boolean }>(`select section_access_request('milestones') as asked`),
      ),
    ).toEqual({ asked: false });
    const request = await one<{ worker_id: string; section: string; actor_id: string }>(
      `select worker_id, section, actor_id from account_notifications
       where user_id = $1 and kind = 'access_requested'`,
      [owner],
    );
    expect(request).toEqual({ worker_id: callerWorker, section: "milestones", actor_id: caller });

    // Only the owner of the worker may approve.
    expect(
      await attempt(stranger, `select section_access_approve($1, 'milestones')`, [callerWorker]),
    ).toContain("access_request_target");
    expect(
      await attempt(caller, `select section_access_approve($1, 'milestones')`, [callerWorker]),
    ).toContain("access_request_target");
    expect(
      await attempt(owner, `select section_access_approve($1, 'milestones')`, [callerWorker]),
    ).toBe("ok");
    const granted = await rows<{ action: string }>(
      `select action from worker_permission_grants
       where worker_id = $1 and section = 'milestones' and allowed order by action`,
      [callerWorker],
    );
    expect(granted.map((r) => r.action)).toEqual(["update", "view"]);
    const told = await as(caller, () =>
      rows<{ kind: string; section: string }>(
        `select kind, section from account_notifications where user_id = $1`,
        [caller],
      ),
    );
    expect(told).toEqual([{ kind: "access_granted", section: "milestones" }]);
    // Asking again for what they have is a no.
    expect(
      await as(caller, () =>
        one<{ asked: boolean }>(`select section_access_request('milestones') as asked`),
      ),
    ).toEqual({ asked: false });
  });

  it("clears the narrower scope of the section it opens", async () => {
    await setScope(callerWorker, { contact_tables: [tables.unreached!], pipeline_stages: null });
    await as(owner, () => db.query(`select section_access_approve($1, 'cold_calling')`, [callerWorker]));
    const scope = await one<{ contact_tables: string[] | null }>(
      `select contact_tables from worker_data_scopes where worker_id = $1`,
      [callerWorker],
    );
    expect(scope.contact_tables).toBeNull();
  });
});

describe("the owner's default menu of a worker", () => {
  it("is written by the owner and read by the worker only", async () => {
    await as(owner, () =>
      db.query(
        `insert into worker_nav_defaults (worker_id, owner_id, prefs) values ($1, $2, '{"hidden":["notes"]}')`,
        [callerWorker, owner],
      ),
    );
    expect(
      await as(caller, () => rows(`select prefs from worker_nav_defaults where worker_id = $1`, [callerWorker])),
    ).toEqual([{ prefs: { hidden: ["notes"] } }]);
    expect(
      await as(seller, () => rows(`select prefs from worker_nav_defaults where worker_id = $1`, [callerWorker])),
    ).toHaveLength(0);
    expect(
      await attempt(
        caller,
        `update worker_nav_defaults set prefs = '{}' where worker_id = $1 returning worker_id`,
        [callerWorker],
      ),
    ).toBe("ok");
    expect(
      (await one<{ prefs: unknown }>(`select prefs from worker_nav_defaults where worker_id = $1`, [callerWorker]))
        .prefs,
    ).toEqual({ hidden: ["notes"] });
    expect(
      await attempt(
        owner,
        `update worker_nav_defaults set prefs = '{"nope":[]}' where worker_id = $1`,
        [callerWorker],
      ),
    ).not.toBe("ok");
  });
});

describe("the scope past the row policies (K32)", () => {
  it("lets a worker trash only a contact in sight", async () => {
    await setScope(callerWorker, { contact_tables: [tables.unreached!, tables.no_answer!] });
    const inside = await addContact("Scope Koš Uvnitř", "no_answer");
    const outside = await addContact("Scope Koš Venku", "failed");
    expect(await attempt(caller, `select trash_record('contact', $1)`, [outside])).toContain(
      "not_allowed",
    );
    const kept = await one<{ deleted_at: string | null }>(
      `select deleted_at from contacts where id = $1`,
      [outside],
    );
    expect(kept.deleted_at).toBeNull();
    expect(await attempt(caller, `select trash_record('contact', $1)`, [inside])).toBe("ok");
  });

  it("lets a worker trash only a deal of a stage they see", async () => {
    const stages = await rows<{ id: string }>(
      `select id from pipeline_stages where user_id = $1 order by position`,
      [owner],
    );
    const hidden = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title) values ($1, $2, 'Scope koš obchod') returning id`,
      [owner, stages[1]!.id],
    );
    await as(owner, () =>
      db.query(
        `update worker_permission_grants set allowed = true
         where worker_id = $1 and section = 'pipeline' and action = 'delete'`,
        [sellerWorker],
      ),
    );
    await setScope(sellerWorker, { pipeline_stages: [stages[0]!.id] });
    expect(await attempt(seller, `select trash_record('deal', $1)`, [hidden.id])).toContain(
      "not_allowed",
    );
    await setScope(sellerWorker, { pipeline_stages: null });
  });

  it("finds a contact in sight even when more out of sight match better", async () => {
    await setScope(callerWorker, { contact_tables: [tables.unreached!, tables.no_answer!] });
    const outside: string[] = [];
    for (let i = 0; i < 8; i += 1) outside.push(await addContact(`Kvasnicovka ${i}`, "failed"));
    const inside = await addContact("Kvasnicovka uvnitř seznamu", "no_answer");
    const found = await as(caller, () =>
      rows<{ id: string }>(
        `select id from global_search('Kvasnicovka', '{}', null, array['contact'], 6) where kind = 'contact'`,
      ),
    );
    expect(found.map((r) => r.id)).toContain(inside);
    expect(found.some((r) => outside.includes(r.id))).toBe(false);
    // The owner still finds them all (up to the limit).
    const all = await as(owner, () =>
      rows(`select id from global_search('Kvasnicovka', '{}', null, array['contact'], 6)`),
    );
    expect(all).toHaveLength(6);
  });

  it("leaves the names of contacts out of sight out of the company's timeline", async () => {
    await setScope(callerWorker, { contact_tables: [tables.unreached!, tables.no_answer!] });
    const inside = await addContact("Scope Feed Uvnitř", "no_answer");
    const outside = await addContact("Scope Feed Venku", "failed");
    await db.query(
      `insert into activity_log (space_id, actor_id, verb, object_kind, object_id, summary)
       values ($1, $2, 'created', 'contact', $3, '{"title":"Scope Feed Uvnitř"}'),
              ($1, $2, 'created', 'contact', $4, '{"title":"Scope Feed Venku"}')`,
      [owner, caller, inside, outside],
    );
    const feed = await as(caller, () =>
      rows<{ object_id: string; summary: Record<string, unknown> }>(
        `select object_id, summary from activity_feed($1, now() - interval '1 hour', now() + interval '1 hour')
         where object_id = any ($2)`,
        [owner, [inside, outside]],
      ),
    );
    const titleOf = (id: string) => feed.find((row) => row.object_id === id)?.summary.title;
    expect(titleOf(inside)).toBe("Scope Feed Uvnitř");
    expect(feed.some((row) => row.object_id === outside)).toBe(true);
    expect(titleOf(outside)).toBeUndefined();
    const owners = await as(owner, () =>
      rows<{ summary: Record<string, unknown> }>(
        `select summary from activity_feed($1, now() - interval '1 hour', now() + interval '1 hour')
         where object_id = $2`,
        [owner, outside],
      ),
    );
    expect(owners[0]?.summary.title).toBe("Scope Feed Venku");
  });
});

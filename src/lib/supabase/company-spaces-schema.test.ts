// @vitest-environment node
//
// More own companies under one account (38.1, step 4 of docs/vic-firem.md):
// a company added with "Add a company" is a technical account the server
// makes, and the person owns it through a membership with role 'owner'.
// This test makes one the way the server does (auth user, then
// space_create_finish) and checks that the two companies of the same owner
// never mix: row level security (the isolation sweep for their workers and a
// stranger), the functions that act in the active company (search, the
// dashboard's context, the connector's gate, the people of a company), the
// plan, the AI spend, archiving and the cap.

import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applyMigrations,
  dropCheckConstraints,
  migrationFiles,
  ONE_PER_ACCOUNT,
  openStubbedDb,
  pgSession,
  sweepTargets,
  type Target,
} from "./pglite-harness";

let db: PGlite;
const session = pgSession(() => db);
const { rows, one, asUser, asServer, createAuthUser, hire } = session;

/** The person with their own space P and the added company T. */
let person: string;
let company: string;
/** A worker of P (every right), a worker of T (every right), a stranger. */
let workerOfP: string;
let workerOfT: string;
let stranger: string;

/** The technical owner the server makes through the admin API (auth user + sign-up trigger). */
async function makeCompanyAccount(locale: "cs" | "en" = "en") {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [`space-${crypto.randomUUID()}@spaces.gradus.local`, JSON.stringify({ locale })],
  );
  await db.query(`select initialize_user($1, $2)`, [id, locale]);
  // The sign-up trigger starts a trial for every new account; the function removes it.
  await db.query(`update subscriptions set status = 'trialing', trial_ends_at = now() + interval '14 days' where user_id = $1`, [id]);
  return id;
}

async function addCompany(owner: string, name = "Swift Studio") {
  const space = await makeCompanyAccount();
  await asServer();
  await db.query(`select space_create_finish($1, $2, $3, 'agency', 'EUR', 'en')`, [space, owner, name]);
  return space;
}

async function workspace() {
  return (await one<{ ws: string }>(`select current_workspace_id() as ws`)).ws;
}

beforeAll(async () => {
  db = await openStubbedDb();
  await applyMigrations(db, migrationFiles());
  await createAuthUser(); // the very first account owns the application
  person = await createAuthUser();
  workerOfP = await createAuthUser();
  workerOfT = await createAuthUser();
  stranger = await createAuthUser();
  await asServer();
  await db.query(`update profiles set display_name = 'Pavla' where id = $1`, [person]);
  company = await addCompany(person);
  await hire(person, workerOfP, "all");
  await hire(company, workerOfT, "all");
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("adding a company", () => {
  it("makes the person its owner through a membership, with the company's things ready", async () => {
    await asServer();
    const membership = await rows<{ role: string; status: string }>(
      `select role, status from memberships where user_id = $1 and space_id = $2`,
      [person, company],
    );
    expect(membership).toEqual([{ role: "owner", status: "active" }]);
    const { created_by } = await one<{ created_by: string }>(
      `select created_by from spaces where id = $1`,
      [company],
    );
    expect(created_by).toBe(person);
    // Pipeline stages and contact tables in the company's language.
    const { stages, tables } = await one<{ stages: number; tables: number }>(
      `select (select count(*)::int from pipeline_stages where user_id = $1) as stages,
              (select count(*)::int from contact_tables where user_id = $1) as tables`,
      [company],
    );
    const own = await one<{ tables: number }>(
      `select count(*)::int as tables from contact_tables where user_id = $1`,
      [person],
    );
    expect(stages).toBe(6);
    expect(tables).toBe(own.tables);
    const profile = await one<{
      company_name: string;
      industry: string;
      display_name: string;
      is_internal: boolean;
    }>(`select company_name, industry, display_name, is_internal from profiles where id = $1`, [company]);
    expect(profile).toEqual({
      company_name: "Swift Studio",
      industry: "agency",
      display_name: "Pavla",
      is_internal: true,
    });
    const settings = await one<{ currency: string; locale: string }>(
      `select currency, locale from user_settings where user_id = $1`,
      [company],
    );
    expect(settings).toEqual({ currency: "EUR", locale: "en" });
    // No plan, trial or role of its own.
    const { subs, roles } = await one<{ subs: number; roles: number }>(
      `select (select count(*)::int from subscriptions where user_id = $1) as subs,
              (select count(*)::int from user_roles where user_id = $1) as roles`,
      [company],
    );
    expect({ subs, roles }).toEqual({ subs: 0, roles: 0 });
  });

  it("is refused for anything but a fresh technical account of the server", async () => {
    await asServer();
    const other = await createAuthUser();
    await expect(
      db.query(`select space_create_finish($1, $2, 'X', null, 'EUR', 'en')`, [other, person]),
    ).rejects.toThrow(/invalid_space/);
    await expect(
      db.query(`select space_create_finish($1, $2, 'X', null, 'EUR', 'en')`, [company, person]),
    ).rejects.toThrow(/invalid_space/);
    // A company can not add companies; neither can a signed-in client call it.
    const fresh = await makeCompanyAccount();
    await asServer();
    await expect(
      db.query(`select space_create_finish($1, $2, 'X', null, 'EUR', 'en')`, [fresh, company]),
    ).rejects.toThrow(/not_allowed/);
    await asUser(person);
    await expect(
      db.query(`select space_create_finish($1, $2, 'X', null, 'EUR', 'en')`, [fresh, person]),
    ).rejects.toThrow();
    await asServer();
  });

  it("stops at the cap of own companies (the own space counts)", async () => {
    const someone = await createAuthUser();
    await asServer();
    await db.query(
      `insert into app_settings (key, value) values ('owned_spaces_cap', '{"max": 2}')
       on conflict (key) do update set value = excluded.value`,
    );
    await asUser(someone);
    expect(await one(`select owned, cap from space_can_create()`)).toEqual({ owned: 1, cap: 2 });
    await addCompany(someone, "Second");
    await asUser(someone);
    expect(await one(`select owned, cap from space_can_create()`)).toEqual({ owned: 2, cap: 2 });
    const third = await makeCompanyAccount();
    await asServer();
    await expect(
      db.query(`select space_create_finish($1, $2, 'Third', null, 'EUR', 'en')`, [third, someone]),
    ).rejects.toThrow(/space_limit/);
    await db.query(`delete from app_settings where key = 'owned_spaces_cap'`);
    // A company's technical owner may not add any.
    await asUser(company);
    expect(await rows(`select * from space_can_create()`)).toEqual([]);
    await asServer();
  });

  it("never makes the owner a worker of their own company", async () => {
    await asServer();
    await expect(hire(company, person, "all")).rejects.toThrow(/space_owner/);
    await expect(
      db.query(
        `insert into memberships (user_id, space_id, role, status) values ($1, $2, 'owner', 'active')`,
        [stranger, workerOfP],
      ),
    ).rejects.toThrow(/owner_space/);
  });
});

describe("the person owns both companies", () => {
  it("owned_spaces(): the own space first, then the company; is_space_owner() agrees", async () => {
    await asUser(person);
    expect((await one<{ s: string[] }>(`select owned_spaces() as s`)).s).toEqual([person, company]);
    expect((await one<{ v: boolean }>(`select is_space_owner($1) as v`, [company])).v).toBe(true);
    await asUser(workerOfT);
    expect((await one<{ s: string[] }>(`select owned_spaces() as s`)).s).toEqual([workerOfT]);
    expect((await one<{ v: boolean }>(`select is_space_owner($1) as v`, [company])).v).toBe(false);
    await asServer();
  });

  it("the header picks the active company; the switcher lists both as own", async () => {
    await asUser(person, company);
    expect(await workspace()).toBe(company);
    await asUser(person, person);
    expect(await workspace()).toBe(person);
    await asUser(person);
    expect(await workspace()).toBe(person);
    const spaces = await rows<{ space_id: string; role: string; company_name: string | null }>(
      `select space_id, role, company_name from my_spaces()`,
    );
    expect(spaces.filter((s) => s.role === "owner").map((s) => s.space_id).sort()).toEqual(
      [person, company].sort(),
    );
    // The worker of T sees it as a company they work for, and not P.
    await asUser(workerOfT);
    const theirs = await rows<{ space_id: string; role: string }>(`select space_id, role from my_spaces()`);
    expect(theirs).toContainEqual({ space_id: company, role: "worker" });
    expect(theirs.map((s) => s.space_id)).not.toContain(person);
    await asServer();
  });

  it("the owner belongs to the company like in their own (assignees, guards)", async () => {
    await asUser(person, company);
    const { v } = await one<{ v: boolean }>(`select is_workspace_member($1, $2) as v`, [company, person]);
    expect(v).toBe(true);
    const { full } = await one<{ full: boolean }>(
      `select has_permission($1, 'pipeline', 'delete') and has_section_access($1, 'finance', 'edit') as full`,
      [company],
    );
    expect(full).toBe(true);
    await asServer();
  });
});

// -----------------------------------------------------------------------------
// The sweep: a row of P and a row of T in every table with row level security
// -----------------------------------------------------------------------------

describe("row level security keeps the companies apart", () => {
  let targets: Target[] = [];
  const visible = async (uid: string, target: Target, space: string) => {
    await asUser(uid, space);
    try {
      const { n } = await one<{ n: number }>(
        `select count(*)::int as n from public."${target.table}" where "${target.ownerColumn}" = $1`,
        [space],
      );
      return n;
    } catch {
      return 0;
    } finally {
      await asServer();
    }
  };

  beforeAll(async () => {
    targets = (await sweepTargets(session)).filter(
      (t) => !t.personal && !ONE_PER_ACCOUNT.has(t.table) && t.table !== "memberships",
    );
    await dropCheckConstraints(session, db);
    await db.exec(`set session_replication_role = replica`);
    for (const target of targets) {
      for (const space of [person, company]) {
        await db.exec(target.insertSql(space)).catch(() => undefined);
      }
    }
    await db.exec(`set session_replication_role = origin`);
  }, 120_000);

  it("a worker of P sees nothing of T, a worker of T nothing of P, a stranger nothing", async () => {
    const leaks: string[] = [];
    for (const target of targets) {
      for (const [who, space] of [
        [workerOfP, company],
        [workerOfT, person],
        [stranger, company],
        [stranger, person],
      ] as const) {
        const n = await visible(who, target, space);
        if (n > 0) leaks.push(`${target.table}.${target.ownerColumn}: ${who === stranger ? "stranger" : who === workerOfP ? "workerOfP" : "workerOfT"} sees ${n} of ${space === person ? "P" : "T"}`);
      }
    }
    expect(leaks).toEqual([]);
  }, 300_000);

  it("the owner sees the rows of both (the app filters by the active company)", async () => {
    let both = 0;
    for (const target of targets.filter((t) => ["deals", "contacts", "crm_tasks", "invoices"].includes(t.table))) {
      const ofP = await visible(person, target, person);
      const ofT = await visible(person, target, company);
      if (ofP > 0 && ofT > 0) both += 1;
    }
    expect(both).toBe(4);
  }, 120_000);

  it("the technical owner of T is nobody's person: the spaces table shows only the own", async () => {
    await asUser(person);
    expect((await rows<{ id: string }>(`select id from spaces`)).map((r) => r.id)).toEqual([company]);
    for (const uid of [workerOfP, workerOfT, stranger]) {
      await asUser(uid);
      expect(await rows(`select id from spaces`)).toEqual([]);
    }
    await asServer();
  });
});

// -----------------------------------------------------------------------------
// Functions that act in the active company
// -----------------------------------------------------------------------------

describe("functions of the active company do not mix the two", () => {
  let contactOfP = "";
  let contactOfT = "";

  beforeAll(async () => {
    await asUser(person, person);
    contactOfP = (
      await one<{ id: string }>(
        `insert into contacts (user_id, company_name) values ($1, 'Probe Alfa') returning id`,
        [person],
      )
    ).id;
    await asUser(person, company);
    contactOfT = (
      await one<{ id: string }>(
        `insert into contacts (user_id, company_name) values ($1, 'Probe Beta') returning id`,
        [company],
      )
    ).id;
    await asServer();
  });

  it("search (⌘K) finds only the active company's records", async () => {
    const found = async (space: string) => {
      await asUser(person, space);
      const list = await rows<{ id: string }>(`select id from global_search('Probe')`);
      await asServer();
      return list.map((r) => r.id);
    };
    const inT = await found(company);
    expect(inT).toContain(contactOfT);
    expect(inT).not.toContain(contactOfP);
    const inP = await found(person);
    expect(inP).toContain(contactOfP);
    expect(inP).not.toContain(contactOfT);
  });

  it("the people of a company: the owner as a person in both, the other company's workers in neither", async () => {
    await asUser(person, company);
    const inT = await rows<{ user_id: string }>(`select user_id from crm_task_assignees()`);
    await asUser(person, person);
    const inP = await rows<{ user_id: string }>(`select user_id from crm_task_assignees()`);
    await asServer();
    expect(inT.map((r) => r.user_id)).toContain(workerOfT);
    expect(inT.map((r) => r.user_id)).not.toContain(workerOfP);
    expect(inP.map((r) => r.user_id)).toContain(workerOfP);
    expect(inP.map((r) => r.user_id)).not.toContain(workerOfT);
  });

  it("the dashboard's context and the connector's gate answer for the asked company", async () => {
    await asUser(workerOfP, person);
    const { other } = await one<{ other: unknown }>(`select dashboard_context($1) as other`, [company]);
    expect(other).toBeNull();
    await asUser(person, company);
    const { ok } = await one<{ ok: boolean }>(`select dashboard_context($1) is not null as ok`, [company]);
    expect(ok).toBe(true);
    await asUser(workerOfT, company);
    const { open } = await one<{ open: boolean | null }>(`select mcp_space_open($1) as open`, [person]);
    expect(open).not.toBe(true);
    await asServer();
  });
});

// -----------------------------------------------------------------------------
// Plan, AI and archiving
// -----------------------------------------------------------------------------

describe("the company rides on the person's plan", () => {
  it("current_plan(T) is the person's, read only after the person's trial", async () => {
    await asUser(person, company);
    const plan = async (space: string) =>
      await one<{ plan_key: string; status: string; read_only: boolean }>(
        `select plan_key, status, read_only from current_plan($1)`,
        [space],
      );
    expect(await plan(company)).toEqual(await plan(person));
    await asServer();
    await db.query(
      `update subscriptions set plan_key = 'pro', status = 'trialing', trial_ends_at = now() - interval '1 day' where user_id = $1`,
      [person],
    );
    await asUser(person, company);
    expect((await plan(company)).read_only).toBe(true);
    await expect(
      db.query(`insert into contacts (user_id, company_name) values ($1, 'Late')`, [company]),
    ).rejects.toThrow(/read_only/);
    await asServer();
    await db.query(
      `update subscriptions set trial_ends_at = now() + interval '10 days', current_period_end = now() + interval '10 days' where user_id = $1`,
      [person],
    );
    await asUser(person, company);
    expect((await plan(company)).read_only).toBe(false);
    await asServer();
  });

  it("the AI spend and answers of a company count with the person's other companies", async () => {
    await asServer();
    const since = "now() - interval '1 day'";
    const spend = async (space: string) =>
      Number(
        (await one<{ v: string }>(`select jarvis_space_month_spend($1, ${since}) as v`, [space])).v,
      );
    const before = await spend(person);
    await db.query(
      `insert into ai_usage (user_id, space_id, model, cost_usd, success, purpose)
       values ($1, $2, 'claude-haiku', 1.5, true, 'chat')`,
      [person, company],
    );
    expect(await spend(person)).toBeCloseTo(before + 1.5);
    expect(await spend(company)).toBeCloseTo(before + 1.5);
    // Another account's spend stays its own.
    expect(await spend(stranger)).toBe(0);
  });

  it("what the plan allows in the company is the person's (connector, scheduler, e-mail lookups, add-ons)", async () => {
    await asServer();
    await db.query(`update subscriptions set add_ons = '{no_branding}' where user_id = $1`, [person]);
    const same = async (sql: string) => {
      const [p, c] = await Promise.all([person, company].map((id) => one<{ v: unknown }>(sql, [id])));
      return { p: p.v, c: c.v };
    };
    for (const sql of [
      `select plan_allows_mcp($1) as v`,
      `select scheduler_types_limit_of($1) as v`,
      `select contact_email_lookups_limit_of($1) as v`,
      `select account_has_add_on($1, 'no_branding') as v`,
    ]) {
      const { p, c } = await same(sql);
      expect(c, sql).toEqual(p);
    }
    expect((await one<{ v: boolean }>(`select account_has_add_on($1, 'no_branding') as v`, [company])).v).toBe(true);
    await db.query(`update subscriptions set add_ons = '{}' where user_id = $1`, [person]);
  });

  it("the plan catalog accepts own companies in the price (prepared, not used yet)", async () => {
    await asServer();
    const ok = async (patch: string) =>
      (
        await one<{ v: boolean }>(
          `select plan_catalog_plan_ok(p || $1::jsonb) as v
           from plan_catalog_versions v cross join lateral jsonb_array_elements(v.payload) p
           where v.status = 'published' and p ->> 'key' = 'pro'`,
          [patch],
        )
      ).v;
    expect(await ok(`{}`)).toBe(true);
    expect(await ok(`{"included_spaces": null, "per_space": null}`)).toBe(true);
    expect(await ok(`{"included_spaces": 3}`)).toBe(true);
    expect(await ok(`{"included_spaces": 0}`)).toBe(false);
    expect(await ok(`{"included_spaces": 1.5}`)).toBe(false);
    expect(await ok(`{"per_space": "cheap"}`)).toBe(false);
  });

  it("the technical owner is in no metric of users", async () => {
    await asServer();
    const { inside } = await one<{ inside: boolean }>(
      `select $1 = any (metric_users('Europe/Prague', true, '{}')) as inside`,
      [company],
    );
    expect(inside).toBe(false);
  });
});

describe("renaming and archiving", () => {
  it("only the owner renames the company", async () => {
    await asUser(workerOfT, company);
    await expect(db.query(`select space_rename($1, 'Hijack')`, [company])).rejects.toThrow(/not_found/);
    await asUser(person, company);
    expect((await one<{ v: string }>(`select space_rename($1, '  Swift  ') as v`, [company])).v).toBe("Swift");
    await expect(db.query(`select space_rename($1, '   ')`, [company])).rejects.toThrow(/invalid_name/);
    await asServer();
  });

  it("the own space can not be archived, nor somebody else's company", async () => {
    await asUser(person);
    await expect(db.query(`select space_archive($1)`, [person])).rejects.toThrow(/space_personal/);
    await asUser(workerOfT, company);
    await expect(db.query(`select space_archive($1)`, [company])).rejects.toThrow(/not_found/);
    await asServer();
  });

  it("archived: out of the switcher and the active space, read only, back within 30 days", async () => {
    await asUser(person, company);
    await db.query(`select space_archive($1)`, [company]);
    expect(await workspace()).toBe(person);
    expect((await one<{ s: string[] }>(`select owned_spaces() as s`)).s).toEqual([person]);
    expect((await rows<{ space_id: string }>(`select space_id from my_spaces()`)).map((s) => s.space_id)).not.toContain(company);
    const archived = await rows<{ space_id: string; restorable: boolean }>(
      `select space_id, restorable from my_archived_spaces()`,
    );
    expect(archived).toEqual([{ space_id: company, restorable: true }]);
    // The worker of T is back in their own space and can not write into T.
    await asUser(workerOfT, company);
    expect(await workspace()).toBe(workerOfT);
    await expect(
      db.query(`insert into contacts (user_id, company_name) values ($1, 'While archived')`, [company]),
    ).rejects.toThrow();
    // Brought back.
    await asUser(person);
    await db.query(`select space_restore($1)`, [company]);
    await asUser(person, company);
    expect(await workspace()).toBe(company);
    // After 30 days it stays archived.
    await asServer();
    await db.query(`update spaces set archived_at = now() - interval '31 days' where id = $1`, [company]);
    await asUser(person);
    await expect(db.query(`select space_restore($1)`, [company])).rejects.toThrow(/restore_expired/);
    await asServer();
    await db.query(`update spaces set archived_at = null where id = $1`, [company]);
  });
});

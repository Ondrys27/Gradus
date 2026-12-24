// @vitest-environment node
//
// Owner equivalence (37.1, path B of docs/vic-firem.md): the safety net of
// the owner rewrite. Every migration runs in PGlite; the policies and
// functions are snapshotted just before the first migration of the rewrite
// (REWRITE_FROM). A matrix of accounts gets data in every table with row
// level security, and the harness (pglite-equivalence.ts) compares what each
// account sees and may write under the old and the new definitions, with
// every x-gradus-space header the app could send (none, own, foreign,
// forged). 37.1 only adds owned_spaces() and is_space_owner(), compared with
// their hand-written equivalents; 37.2 (policies) and 37.3 (functions) extend
// the comparisons below.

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
} from "./pglite-harness";
import {
  buildShadows,
  compareExpressions,
  comparePolicies,
  evaluatePolicy,
  HARNESS_ERRORS,
  installSnapshotFunction,
  snapshotFunctions,
  snapshotPolicies,
  type FunctionSnapshot,
  type HeaderCase,
  type Persona,
  type PolicySnapshot,
} from "./pglite-equivalence";

/** The first migration of the owner rewrite: the snapshot is the schema just before it. */
const REWRITE_FROM = "20270111090000_owner_helpers.sql";

let db: PGlite;
const session = pgSession(() => db);
const { rows, one, asServer, createAuthUser, hire } = session;

let policiesBefore: Map<string, PolicySnapshot>;
let policiesAfter: Map<string, PolicySnapshot>;
let functionsBefore: Map<string, FunctionSnapshot>;

const ids = {
  ownerA: "",
  ownerB: "",
  workerFull: "",
  workerView: "",
  workerOwn: "",
  workerEnded: "",
  loner: "",
};
/** The worker record of the "own only" worker in A (rows the seed puts in their care). */
let workerOwnRecord = "";

const FORGED = "00000000-0000-4000-8000-000000000001";

let personas: Persona[] = [];
let signedIn: Persona[] = [];
const anon: Persona = { name: "anon", uid: null };

/** Every header the app could send: none, the own space, A, B, forged, not a uuid. */
const HEADERS: HeaderCase[] = [
  { name: "none", value: () => undefined },
  { name: "own", value: (p) => p.uid ?? undefined },
  { name: "A", value: () => ids.ownerA },
  { name: "B", value: () => ids.ownerB },
  { name: "forged", value: () => FORGED },
  { name: "garbage", value: () => "not-a-uuid" },
];
/** Policies must not depend on the header at all; two cases keep the run short. */
const POLICY_HEADERS = HEADERS.filter((h) => h.name === "none" || h.name === "B");

/** Single-column foreign keys of a public table to auth.users or workers. */
async function peopleColumns(table: string) {
  return await rows<{ column: string; target: string }>(
    `select a.attname::text as column, k.confrelid::regclass::text as target
     from pg_constraint k
     join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
     where k.contype = 'f' and k.conrelid = ('public.' || quote_ident($1))::regclass
       and array_length(k.conkey, 1) = 1
       and k.confrelid in ('auth.users'::regclass, 'public.workers'::regclass)`,
    [table],
  );
}

beforeAll(async () => {
  db = await openStubbedDb();
  const files = migrationFiles();
  const cut = files.indexOf(REWRITE_FROM);
  expect(cut).toBeGreaterThan(0);
  await applyMigrations(db, files.slice(0, cut));
  policiesBefore = await snapshotPolicies(session);
  functionsBefore = await snapshotFunctions(session);
  await applyMigrations(db, files.slice(cut));
  policiesAfter = await snapshotPolicies(session);

  // The accounts. The first account ever owns the application; A is not it.
  await createAuthUser();
  ids.ownerA = await createAuthUser();
  ids.ownerB = await createAuthUser();
  ids.workerFull = await createAuthUser();
  ids.workerView = await createAuthUser();
  ids.workerOwn = await createAuthUser();
  ids.workerEnded = await createAuthUser();
  // An account only for the administration: no space, no membership.
  ids.loner = await createAuthUser({ admin_invite: "true" });

  const catalog = await rows<{ section: string; action: string }>(
    `select section, action from permission_catalog()`,
  );
  const pairs = (keep: (action: string) => boolean): Array<[string, string]> =>
    catalog.filter((c) => keep(c.action)).map((c) => [c.section, c.action]);
  await hire(ids.ownerA, ids.workerFull, "all");
  await hire(
    ids.ownerA,
    ids.workerView,
    pairs((action) => action === "view"),
  );
  workerOwnRecord = await hire(
    ids.ownerA,
    ids.workerOwn,
    pairs((action) => action !== "view_all"),
  );
  await hire(ids.ownerA, ids.workerEnded, "all", "inactive");

  personas = [
    { name: "ownerA", uid: ids.ownerA },
    { name: "ownerB", uid: ids.ownerB },
    { name: "workerFull", uid: ids.workerFull },
    { name: "workerView", uid: ids.workerView },
    { name: "workerOwn", uid: ids.workerOwn },
    { name: "workerEnded", uid: ids.workerEnded },
    { name: "loner", uid: ids.loner },
    anon,
  ];
  signedIn = personas.filter((p) => p.uid !== null);

  // The data: in every table with row level security a row of A, a row of A
  // naming the "own only" worker in every people column, and a row of B. A
  // throw-away database: checks, triggers and foreign keys off for the seed.
  const targets = await sweepTargets(session);
  await dropCheckConstraints(session, db);
  await db.exec(`set session_replication_role = replica`);
  for (const target of targets) {
    if (ONE_PER_ACCOUNT.has(target.table) && !target.personal) continue;
    const people: Record<string, string> = {};
    for (const { column, target: to } of await peopleColumns(target.table)) {
      people[column] =
        to === "auth.users" ? `'${ids.workerOwn}'::uuid` : `'${workerOwnRecord}'::uuid`;
    }
    for (const [owner, extra] of [
      [ids.ownerA, {}],
      [ids.ownerA, people],
      [ids.ownerB, {}],
    ] as const) {
      // A unique key may refuse the second row of A; the first one is enough.
      await db.exec(target.insertSql(owner, extra)).catch(() => undefined);
    }
  }
  // Files in storage: each bucket a policy names, under A, B and the worker.
  const buckets = await rows<{ bucket: string }>(
    `select distinct substring(coalesce(qual, with_check) from 'bucket_id = ''([^'']+)''') as bucket
     from pg_policies where schemaname = 'storage'`,
  );
  for (const { bucket } of buckets) {
    if (!bucket) continue;
    for (const [folder, owner] of [
      [ids.ownerA, ids.ownerA],
      [ids.ownerA, ids.workerOwn],
      [ids.ownerB, ids.ownerB],
      [ids.workerOwn, ids.workerOwn],
    ]) {
      await db.query(`insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)`, [
        bucket,
        `${folder}/${workerOwnRecord}/file.pdf`,
        owner,
      ]);
    }
  }
  await db.exec(`set session_replication_role = origin`);
  await buildShadows(db, session);
}, 300_000);

afterAll(async () => {
  await db?.close();
});

describe("the matrix", () => {
  it("has every kind of account the rewrite must keep apart", async () => {
    await asServer();
    const membership = async (uid: string) =>
      await rows<{ space_id: string; role: string; status: string }>(
        `select space_id, role, status from memberships where user_id = $1 order by role`,
        [uid],
      );
    expect(await membership(ids.loner)).toEqual([]);
    expect((await membership(ids.workerEnded)).find((m) => m.role === "worker")).toMatchObject({
      space_id: ids.ownerA,
      status: "removed",
    });
    for (const uid of [ids.workerFull, ids.workerView, ids.workerOwn]) {
      expect((await membership(uid)).find((m) => m.role === "worker")).toMatchObject({
        space_id: ids.ownerA,
        status: "active",
      });
    }
    const can = async (uid: string, section: string, action: string) => {
      await session.asUser(uid);
      const { ok } = await one<{ ok: boolean }>(`select has_permission($1, $2, $3) as ok`, [
        ids.ownerA,
        section,
        action,
      ]);
      await asServer();
      return ok;
    };
    expect(await can(ids.workerFull, "pipeline", "view_all")).toBe(true);
    expect(await can(ids.workerOwn, "pipeline", "view_all")).toBe(false);
    expect(await can(ids.workerOwn, "pipeline", "update")).toBe(true);
    expect(await can(ids.workerView, "pipeline", "view")).toBe(true);
    expect(await can(ids.workerView, "pipeline", "update")).toBe(false);
  });

  it("has data of A and B in the tables (the seed did not come up empty)", async () => {
    await asServer();
    for (const table of ["deals", "contacts", "notes", "invoices", "workers", "chat_messages"]) {
      const column = table === "workers" || table === "chat_messages" ? "owner_id" : "user_id";
      const { a, b } = await one<{ a: number; b: number }>(
        `select count(*) filter (where "${column}" = $1)::int as a,
                count(*) filter (where "${column}" = $2)::int as b
         from public."${table}"`,
        [ids.ownerA, ids.ownerB],
      );
      expect(a, table).toBeGreaterThan(0);
      expect(b, table).toBeGreaterThan(0);
    }
  });
});

describe("the harness", () => {
  it("reads every policy for an account and for anon", async () => {
    const unreadable: string[] = [];
    let passing = 0;
    for (const policy of policiesAfter.values()) {
      for (const persona of [personas[2]!, anon]) {
        const outcome = await evaluatePolicy(session, policy, persona, undefined);
        for (const value of [outcome.using, outcome.check]) {
          if (value.startsWith("[") && value !== "[]") passing += 1;
          const code = value.startsWith("error:") ? value.slice(6) : null;
          if (code && HARNESS_ERRORS.has(code)) {
            unreadable.push(`${policy.tablename}.${policy.policyname} ${persona.name}: ${value}`);
          }
        }
      }
    }
    expect(unreadable).toEqual([]);
    expect(policiesAfter.size).toBeGreaterThan(300);
    // The worker with every right of A passes a good part of them on the seed.
    expect(passing).toBeGreaterThan(150);
  }, 120_000);

  it("finds a policy that lets other rows through, and none in an unchanged one", async () => {
    const original = policiesAfter.get("public.deals.deals_select_workspace")!;
    expect(original).toBeDefined();
    const key = `${original.schemaname}.${original.tablename}.${original.policyname}`;
    const before = new Map([[key, original]]);
    const same = await comparePolicies(
      session,
      before,
      new Map([[key, { ...original, qual: `(${original.qual})` }]]),
      personas,
      POLICY_HEADERS,
    );
    expect(same.compared).toEqual([key]);
    expect(same.differences).toEqual([]);
    const leaky = await comparePolicies(
      session,
      before,
      new Map([[key, { ...original, qual: "true" }]]),
      personas,
      POLICY_HEADERS,
    );
    expect(leaky.differences.length).toBeGreaterThan(0);
    expect(leaky.differences.join("\n")).toContain("workerView");
  });

  it("compares an old function from the snapshot with the current one", async () => {
    const old = functionsBefore.get("member_spaces()");
    expect(old).toBeDefined();
    await installSnapshotFunction(db, old!);
    const differences = await compareExpressions(
      session,
      {
        label: "member_spaces",
        oldSql: "eq_old.member_spaces()",
        newSql: "public.member_spaces()",
      },
      signedIn,
      HEADERS,
    );
    expect(differences).toEqual([]);
  });
});

describe("policies since the snapshot", () => {
  it("every changed policy lets the same rows through for every account", async () => {
    const { differences } = await comparePolicies(
      session,
      policiesBefore,
      policiesAfter,
      personas,
      POLICY_HEADERS,
    );
    expect(differences).toEqual([]);
  }, 300_000);
});

describe("owned_spaces() and is_space_owner()", () => {
  it("answer like their hand-written equivalent for every account and header", async () => {
    const spaces = () => [[ids.ownerA], [ids.ownerB], [ids.workerOwn], [FORGED], [null]];
    expect(
      await compareExpressions(
        session,
        {
          label: "owned_spaces",
          oldSql: "array_remove(array[auth.uid()], null)",
          newSql: "public.owned_spaces()",
        },
        signedIn,
        HEADERS,
      ),
    ).toEqual([]);
    expect(
      await compareExpressions(
        session,
        {
          label: "is_space_owner",
          oldSql: "$1::uuid = auth.uid()",
          newSql: "public.is_space_owner($1::uuid)",
          params: spaces(),
        },
        signedIn,
        HEADERS,
      ),
    ).toEqual([]);
  });

  it("owned_spaces() has no nulls and holds only the own account today", async () => {
    await session.asUser(ids.workerFull, ids.ownerA);
    const { spaces } = await one<{ spaces: string[] }>(`select public.owned_spaces() as spaces`);
    expect(spaces).toEqual([ids.workerFull]);
    await asServer();
    const { empty } = await one<{ empty: string[] }>(`select public.owned_spaces() as empty`);
    expect(empty).toEqual([]);
  });

  it("are stable security definer functions with an empty search path", async () => {
    await asServer();
    const list = await rows<{ name: string; volatile: string; definer: boolean; config: string[] }>(
      `select p.proname::text as name, p.provolatile::text as volatile, p.prosecdef as definer,
              p.proconfig as config
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('owned_spaces', 'is_space_owner')
       order by 1`,
    );
    expect(list).toEqual([
      { name: "is_space_owner", volatile: "s", definer: true, config: ['search_path=""'] },
      { name: "owned_spaces", volatile: "s", definer: true, config: ['search_path=""'] },
    ]);
  });

  it("only signed-in accounts and the server may call them", async () => {
    await asServer();
    const grants = await rows<{ role: string; owned: boolean; owner: boolean }>(
      `select r as role,
              has_function_privilege(r, 'public.owned_spaces()', 'execute') as owned,
              has_function_privilege(r, 'public.is_space_owner(uuid)', 'execute') as owner
       from unnest(array['anon', 'authenticated', 'service_role']) r`,
    );
    expect(grants).toEqual([
      { role: "anon", owned: false, owner: false },
      { role: "authenticated", owned: true, owner: true },
      { role: "service_role", owned: true, owner: true },
    ]);
    await session.asAnon();
    await expect(db.query(`select public.owned_spaces()`)).rejects.toThrow();
    await expect(db.query(`select public.is_space_owner($1)`, [ids.ownerA])).rejects.toThrow();
    await asServer();
  });
});

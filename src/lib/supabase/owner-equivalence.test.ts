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
// their hand-written equivalents; 37.2 rewrites the owner check of the
// policies (scripts/owner-rewrite-policies.ts) and proves below that every
// rewritten policy lets the same rows through and that no policy compares
// the owner with auth.uid() any more; 37.3 rewrites the functions
// (*_owner_functions_*.sql) and compares each with its old definition for
// the whole matrix, with the calls of owner-function-probes.ts.

import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  classifyFunction,
  columnRole,
  SPACE_BUCKETS,
  type SchemaFacts,
} from "../../../scripts/owner-rewrite/classify";
import { FUNCTION_NOTES } from "../../../scripts/owner-rewrite/functions";
import { GENERATED, rewriteExpression } from "../../../scripts/owner-rewrite/policies";
import {
  applyMigrations,
  dropCheckConstraints,
  MIGRATIONS_DIR,
  migrationFiles,
  ONE_PER_ACCOUNT,
  openStubbedDb,
  pgSession,
  sweepTargets,
} from "./pglite-harness";
import { FUNCTION_PROBES, type ProbeContext } from "./owner-function-probes";
import {
  buildShadows,
  compareExpressions,
  compareFunction,
  functionHeader,
  type CallMode,
  knownIds,
  comparePolicies,
  evaluatePolicy,
  HARNESS_ERRORS,
  installSnapshotFunction,
  policyKey,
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
let functionsAfter: Map<string, FunctionSnapshot>;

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

/**
 * A fresh database with every migration, the matrix of accounts and the
 * generic seed (into the module variables). The function comparison of 37.3
 * opens a new one when PGlite has used up its stack (see compareFunction).
 */
async function buildMatrix() {
  db = await openStubbedDb();
  const files = migrationFiles();
  const cut = files.indexOf(REWRITE_FROM);
  expect(cut).toBeGreaterThan(0);
  await applyMigrations(db, files.slice(0, cut));
  policiesBefore = await snapshotPolicies(session);
  functionsBefore = await snapshotFunctions(session);
  await applyMigrations(db, files.slice(cut));
  policiesAfter = await snapshotPolicies(session);
  functionsAfter = await snapshotFunctions(session);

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
}

beforeAll(async () => {
  await buildMatrix();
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

/** Policies of tables that are new since the snapshot (38.1: the companies added with "Add a company"). */
const ADDED_POLICIES = ["public.spaces.spaces_select_own"];

/** `schema.table.policy` of every policy the 37.2 migrations drop and create again. */
function rewrittenPolicies(): string[] {
  const keys: string[] = [];
  for (const file of migrationFiles().filter((f) => GENERATED.test(f))) {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    for (const m of sql.matchAll(/^create policy "([^"]+)" on "([^"]+)"\."([^"]+)"/gm)) {
      keys.push(`${m[2]}.${m[3]}.${m[1]}`);
    }
  }
  return keys;
}

describe("policies since the snapshot", () => {
  let compared: string[] = [];
  let differences: string[] = [];
  /** Per policy: did some account pass some row (old definition = new one)? */
  const passing = new Set<string>();

  beforeAll(async () => {
    // Every header, not just two: the rewrite touches each policy of a space.
    ({ compared, differences } = await comparePolicies(
      session,
      policiesBefore,
      policiesAfter,
      personas,
      HEADERS,
    ));
    for (const key of rewrittenPolicies()) {
      const policy = policiesAfter.get(key);
      if (!policy) continue;
      for (const persona of signedIn) {
        const { using, check } = await evaluatePolicy(session, policy, persona, undefined);
        if ([using, check].some((v) => v.startsWith("[") && v !== "[]")) passing.add(key);
      }
    }
  }, 300_000);

  it("every changed policy lets the same rows through for every account", () => {
    // A policy of a new table has nothing to compare with.
    const added = ADDED_POLICIES.map((key) => `${key}: added`);
    expect(differences.filter((d) => !added.includes(d))).toEqual([]);
  });

  it("37.2: every rewritten policy was compared (same rows seen and written)", () => {
    const rewritten = rewrittenPolicies();
    expect(rewritten.length).toBeGreaterThan(200);
    expect(new Set(rewritten).size).toBe(rewritten.length);
    expect(rewritten.filter((key) => !compared.includes(key))).toEqual([]);
    // Same name, kind, command and roles; USING and WITH CHECK where they were.
    const frame = (p: PolicySnapshot | undefined) =>
      p && [p.permissive, p.cmd, [...p.roles].sort(), p.qual === null, p.with_check === null];
    const changed = rewritten.filter(
      (key) =>
        JSON.stringify(frame(policiesBefore.get(key))) !==
        JSON.stringify(frame(policiesAfter.get(key))),
    );
    expect(changed).toEqual([]);
    // Nothing else is gone or new (38.1 adds the policy of its new table).
    expect([...policiesAfter.keys()].sort()).toEqual(
      [...policiesBefore.keys(), ...ADDED_POLICIES].sort(),
    );
  });

  it("37.2: the comparison is not empty, the seed lets rows through the rewritten policies", () => {
    // Policies the generic seed of one row per account cannot open for
    // anyone: they also need a matching row in another table (the task or
    // deal the row hangs on, a deal the person is on). Their comparison still
    // proves that nobody gains a row; the rewritten part is the same
    // mechanical replacement as everywhere else.
    const known = new Set([
      "public.deal_assignees.deal_assignees_delete",
      "public.deal_assignees.deal_assignees_insert",
      "public.note_links.note_links_insert_own",
      "public.task_attachments.task_attachments_insert",
      "public.task_comments.task_comments_insert",
      "public.task_links.task_links_insert",
    ]);
    const silent = rewrittenPolicies().filter((key) => !passing.has(key));
    expect(silent.filter((key) => !known.has(key))).toEqual([]);
  });
});

/**
 * Policies that still compare a space-like column with auth.uid(), and why:
 * the column is the person there, not the space (37.2 leaves them alone).
 */
const OWNER_CHECK_EXCEPTIONS: Record<string, string> = {
  "public.attachments": "Grady's chat files belong to the person, like the conversations",
  "public.jarvis_suggestions": "Grady's proactive suggestions are the person's",
  "public.sales_analyses": "Grady's sales analysis is saved for the person who ran it",
  "public.calendar_connections": "the person's own calendar connection, in whatever space",
  "public.calendar_connection_calendars": "the calendars of the person's own connection",
  "public.calendar_external_links": "events linked through the person's own connection",
  "public.calendar_subscriptions": "the person's subscribed calendars, in whatever space",
  "public.note_links": "the link belongs to the note, notes are always the person's",
  "public.note_mentions": "the mention belongs to the note, notes are always the person's",
  "public.calendar_events:COALESCE(calendar_owner_id, actor_id, user_id)":
    "whose calendar the event is: a person (calendar owner, else author)",
  "storage.objects:attachments": "Grady's chat files live under the person's folder",
};

describe("no policy compares the owner with auth.uid() (37.2)", () => {
  let facts: SchemaFacts;
  beforeAll(async () => {
    await asServer();
    const list = await rows<{ table: string; columns: string[] }>(
      `select c.relname::text as table, array_agg(a.attname::text) as columns
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
       where n.nspname = 'public' and c.relkind in ('r', 'v')
       group by c.relname`,
    );
    const columns = new Map(list.map((r) => [r.table, r.columns]));
    facts = { columns: (t) => columns.get(t), paramName: () => undefined };
  });

  /** Every comparison with auth.uid() in the policies as they are now. */
  const comparisons = () =>
    [...policiesAfter.values()].flatMap((policy) =>
      [policy.qual, policy.with_check]
        .filter((e): e is string => !!e && e.includes("auth.uid()"))
        .flatMap((e) => {
          const { found, stray } = rewriteExpression(e, policy.tablename, facts);
          return [
            ...found.map((c) => ({ policy, comparison: c })),
            ...(stray ? [{ policy, comparison: null }] : []),
          ];
        }),
    );

  it("the rewrite finds nothing left to rewrite", () => {
    const left = comparisons()
      .filter(({ comparison }) => comparison?.role === "space")
      .map(({ policy, comparison }) => `${policyKey(policy)}: ${comparison!.operand}`);
    expect(left).toEqual([]);
  });

  it("a space-like column next to auth.uid() is only in the listed exceptions", () => {
    // Independent of the person tables of classify.ts: owner_id, space_id,
    // workspace_id, user_id of a table without a second owner column, the
    // first folder of a storage path, a coalesce ending in one of those.
    const spaceLike = (table: string, column: string) =>
      ["owner_id", "space_id", "workspace_id"].includes(column)
        ? !(table === "contacts" && column === "owner_id")
        : column === "user_id" &&
          !["owner_id", "space_id"].some((c) => facts.columns(table)?.includes(c));
    const found = new Map<string, string>();
    for (const { policy, comparison } of comparisons()) {
      if (!comparison) continue;
      const where = `${policy.schemaname}.${policy.tablename}`;
      let key: string | null = null;
      if (comparison.column === "<first folder>") {
        // Avatars and bug reports: the first folder is the person (37.1).
        if (["avatars", "bug-screenshots", "bug-attachments"].includes(comparison.table ?? "")) {
          continue;
        }
        key = `${where}:${comparison.table}`;
      } else if (comparison.column.startsWith("COALESCE")) {
        if (/, user_id\)$/.test(comparison.column)) key = `${where}:${comparison.column}`;
      } else if (comparison.table && spaceLike(comparison.table, comparison.column)) {
        // The person tables of 37.1 (roles, XP, feedback…) say so in classify.ts.
        if (columnRole(comparison.table, comparison.column, facts).role === "actor") {
          const listed = `public.${comparison.table}`;
          key = listed in OWNER_CHECK_EXCEPTIONS ? listed : null;
          if (!key) continue;
        } else key = `public.${comparison.table}`;
      }
      if (key) found.set(key, `${policyKey(policy)}: ${comparison.operand}`);
    }
    const unexplained = [...found]
      .filter(([key]) => !(key in OWNER_CHECK_EXCEPTIONS))
      .map(([key, where]) => `${key} (${where})`);
    expect(unexplained).toEqual([]);
    // Every exception is still needed.
    expect(Object.keys(OWNER_CHECK_EXCEPTIONS).filter((key) => !found.has(key))).toEqual([]);
    // The space buckets go through owned_spaces() like the tables.
    expect([...found.keys()].filter((k) => SPACE_BUCKETS.has(k.split(":")[1] ?? ""))).toEqual([]);
  });

  it("auth.uid() outside a comparison only where it is the person", () => {
    const stray = comparisons()
      .filter(({ comparison }) => comparison === null)
      .map(({ policy }) => policyKey(policy));
    // has_role(auth.uid(), …): the owner of the application reads every screenshot.
    expect([...new Set(stray)]).toEqual(["storage.objects.bug_screenshots_select_author_or_owner"]);
  });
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

// -----------------------------------------------------------------------------
// 37.3: functions
// -----------------------------------------------------------------------------

/** The 37.3 migrations: every function they create again. */
const FUNCTION_MIGRATIONS = /^\d+_owner_functions_\d+\.sql$/;

function rewrittenFunctions(): string[] {
  const names: string[] = [];
  for (const file of migrationFiles().filter((f) => FUNCTION_MIGRATIONS.test(f))) {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    for (const m of sql.matchAll(/^CREATE OR REPLACE FUNCTION public\.([a-z_0-9]+)\(/gm)) {
      names.push(m[1]!);
    }
  }
  return names;
}

/** The snapshot of a function by name (none of the rewritten ones is overloaded). */
function byName(snapshot: Map<string, FunctionSnapshot>, name: string): FunctionSnapshot[] {
  return [...snapshot.values()].filter((f) => f.signature.startsWith(`${name}(`));
}

/** Functions 38.1 added (20270115090000_company_spaces.sql). */
const ADDED_FUNCTIONS = [
  "memberships_owner_guard",
  "my_archived_spaces",
  "owned_spaces_cap",
  "payer_spaces",
  "space_archive",
  "space_archived",
  "space_can_create",
  "space_create_finish",
  "space_payer",
  "space_rename",
  "space_restore",
  "valid_owned_spaces_cap",
];

/**
 * 38.3 (20270117090000_mcp_adoption.sql): the AI connection's metrics. They
 * read accounts and grants for the administration, nothing about who owns a
 * space, so they are not probed like the owner functions.
 */
const METRICS_38_3 = [
  "metric_daily_keys",
  "metric_daily_value",
  "metric_mcp_accounts",
  "metric_mcp_adoption",
  "metric_mcp_funnel",
];

/** Existing functions 38.1 changed outside the 37.3 list; compared with their snapshot below. */
const CHANGED_38_1 = [
  "account_has_add_on",
  "admin_set_app_setting",
  "contact_email_lookups_limit_of",
  "current_workspace_id",
  "jarvis_space_calls",
  "jarvis_space_month_spend",
  "metric_users",
  "plan_allows_mcp",
  "plan_catalog_plan_ok",
  "scheduler_types_limit_of",
  "workspace_read_only",
];

/** Errors one PGlite instance takes before the next function gets a fresh one (it dies near 3 000). */
const ERROR_BUDGET = 1_500;

describe("functions since the snapshot (37.3)", () => {
  let context: (persona: Persona) => ProbeContext;
  let known: Set<string>;

  /**
   * Ties a few seeded rows of A together, so the calls reach the branches
   * that need related rows (an attendee on an event, a comment on a task, a
   * member of a channel…). The old and the new definitions see the same data.
   */
  async function linkSeed() {
    await asServer();
    const first = async (table: string, column: string, owner: string, n = 0) =>
      (
        await rows<{ id: string }>(
          `select id::text from public."${table}" where "${column}" = $1 order by created_at, id limit 1 offset ${n}`,
          [owner],
        )
      )[0]?.id ?? null;
    const A = ids.ownerA;
    const [event, contact, contact2, table, task, comment, channel] = [
      await first("calendar_events", "user_id", A),
      await first("contacts", "user_id", A),
      await first("contacts", "user_id", A, 1),
      (
        await rows<{ id: string }>(
          `select id::text from public.contact_tables where user_id = $1 and system_key = 'meeting_scheduled'`,
          [A],
        )
      )[0]?.id ?? null,
      await first("tasks", "user_id", A),
      await first("task_comments", "space_id", A),
      await first("chat_channels", "owner_id", A),
    ];
    const entries = await rows<{ id: string }>(
      `select id::text from public.contact_table_entries where user_id = $1 order by created_at, id`,
      [A],
    );
    await db.exec(`set session_replication_role = replica`);
    const run = (sql: string, params: unknown[] = []) => db.query(sql, params as never);
    // Days far apart: whoever's time zone a function reads shows in the date.
    await run(`update public.user_settings set timezone = 'Etc/GMT-14' where user_id = $1`, [A]);
    await run(`update public.user_settings set timezone = 'Etc/GMT+12' where user_id = $1`, [
      ids.ownerB,
    ]);
    await run(
      `insert into public.calendar_event_attendees (event_id, space_id, user_id) values ($1, $2, $3)`,
      [event, A, ids.workerOwn],
    );
    for (const [i, entry] of entries.entries()) {
      await run(
        `update public.contact_table_entries set contact_id = $2, table_id = $3 where id = $1`,
        [entry.id, i === 0 ? contact : contact2, table],
      );
    }
    for (const [t, column] of [
      ["contacts", "company_name"],
      ["deals", "title"],
      ["milestones", "title"],
      ["tasks", "title"],
    ]) {
      await run(
        `update public."${t}" set "${column}" = 'Probe Gradus' where user_id = any ($1::uuid[])`,
        [[A, ids.ownerB]],
      );
    }
    await run(`update public.workers set name = 'Probe Gradus' where owner_id = any ($1::uuid[])`, [
      [A, ids.ownerB],
    ]);
    // A meeting the "own only" worker booked yesterday in A.
    await run(
      `insert into public.contact_table_moves (user_id, contact_id, to_table_id, actor_id, created_at)
       values ($1, $2, $3, $4, now() - interval '1 day')`,
      [A, contact, table, ids.workerOwn],
    );
    await run(
      `update public.task_comments set task_kind = 'milestone', task_id = $2, needs_action = true,
         deleted_at = null, author_id = $3 where id = $1`,
      [comment, task, ids.workerOwn],
    );
    await run(
      `insert into public.mcp_grants (user_id, space_id, space_ids, client_id, client_name, level)
       values ($1, $2, array[$2]::uuid[], 'probe', 'Probe', 'read')`,
      [ids.workerOwn, A],
    );
    // Work of the "own only" worker: one session left open two days ago, one just finished.
    await run(
      `insert into public.work_sessions (owner_id, worker_id, started_at, ended_at) values
         ($1, $2, now() - interval '2 days', null),
         ($1, $2, now() - interval '10 minutes', now() - interval '5 minutes')`,
      [A, workerOwnRecord],
    );
    // A's channel is a group of the owner and the worker, with their messages.
    await run(`update public.chat_channels set kind = 'group', archived_at = null where id = $1`, [
      channel,
    ]);
    await run(
      `insert into public.chat_members (channel_id, owner_id, worker_id) values ($1, $2, null), ($1, $2, $3)`,
      [channel, A, workerOwnRecord],
    );
    await run(
      `update public.chat_messages set channel_id = $1, sender_worker_id = $2, sender_is_owner = false,
         created_at = now(), deleted_at = null
       where owner_id = $3`,
      [channel, workerOwnRecord, A],
    );
    await db.exec(`set session_replication_role = origin`);
  }

  /** The seeded rows the calls use, read from the current database. */
  async function readContext() {
    await linkSeed();
    await asServer();
    const cache = new Map<string, string[]>();
    const tables: Array<[string, string]> = [
      ["deals", "user_id"],
      ["contacts", "user_id"],
      ["contact_tables", "user_id"],
      ["contact_table_entries", "user_id"],
      ["calendar_events", "user_id"],
      ["crm_tasks", "user_id"],
      ["milestones", "user_id"],
      ["tasks", "user_id"],
      ["task_comments", "space_id"],
      ["task_dependencies", "space_id"],
      ["worker_tasks", "owner_id"],
      ["chat_messages", "owner_id"],
      ["chat_channels", "owner_id"],
      ["worker_invites", "owner_id"],
    ];
    for (const [table, column] of tables) {
      for (const owner of [ids.ownerA, ids.ownerB]) {
        const list = await rows<{ id: string }>(
          `select id::text from public."${table}" where "${column}" = $1 order by created_at, id limit 2`,
          [owner],
        );
        cache.set(
          `${table}.${column}.${owner}`,
          list.map((r) => r.id),
        );
      }
    }
    const codes = new Map<string, string | null>();
    for (const owner of [ids.ownerA, ids.ownerB]) {
      const row = await rows<{ code: string | null }>(
        `select code from public.worker_invites where owner_id = $1 order by created_at, id limit 1`,
        [owner],
      );
      codes.set(owner, row[0]?.code ?? null);
    }
    const { full } = await one<{ full: string }>(
      `select id::text as full from public.workers where owner_id = $1 and user_id = $2`,
      [ids.ownerA, ids.workerFull],
    );
    const ofB = await rows<{ id: string }>(
      `select id::text from public.workers where owner_id = $1 order by created_at, id limit 1`,
      [ids.ownerB],
    );
    const { key } = await one<{ key: string }>(`select key from public.paths order by key limit 1`);
    known = await knownIds(session);
    context = (persona) => ({
      A: ids.ownerA,
      B: ids.ownerB,
      me: persona.uid,
      forged: FORGED,
      workerOwn: ids.workerOwn,
      workers: { own: workerOwnRecord, full, ofB: ofB[0]?.id ?? null },
      ids: (table, column, owner) => {
        const list = cache.get(`${table}.${column}.${owner}`);
        if (!list) throw new Error(`owner-function-probes: ${table}.${column} is not cached`);
        return list;
      },
      value: (table, column, owner, pick) => {
        if (table !== "worker_invites" || column !== "owner_id" || pick !== "code") {
          throw new Error(`owner-function-probes: ${table}.${pick} is not cached`);
        }
        return codes.get(owner) ?? null;
      },
      pathKey: key,
    });
  }

  beforeAll(readContext);

  it("rewrites each function once, with the same header and grants, and probes every one", () => {
    const rewritten = rewrittenFunctions();
    expect(rewritten.length).toBeGreaterThan(80);
    expect(new Set(rewritten).size).toBe(rewritten.length);
    const problems: string[] = [];
    for (const name of rewritten) {
      const before = byName(functionsBefore, name);
      const after = byName(functionsAfter, name);
      if (before.length !== 1 || after.length !== 1) {
        problems.push(`${name}: ${before.length} before, ${after.length} after`);
        continue;
      }
      const [was, now] = [before[0]!, after[0]!];
      if (functionHeader(was.definition) !== functionHeader(now.definition)) {
        problems.push(`${name}: header changed`);
      }
      if (JSON.stringify(was.executors) !== JSON.stringify(now.executors)) {
        problems.push(`${name}: grants ${was.executors} → ${now.executors}`);
      }
      if (was.definition === now.definition) problems.push(`${name}: unchanged`);
    }
    expect(problems).toEqual([]);
    expect(FUNCTION_PROBES.map((p) => p.name).sort()).toEqual([...rewritten].sort());
    // Nothing else changed since the snapshot (37.1 only added the helpers;
    // 37.4 gave three name functions a @username fallback, nothing about owners;
    // 38.1 added the companies: new functions, and the existing ones below
    // are compared with their snapshot in "38.1" further down).
    const changed = [...functionsAfter.values()]
      .filter((f) => functionsBefore.get(f.signature)?.definition !== f.definition)
      .map((f) => f.signature.split("(")[0]!)
      .filter((name) => !rewritten.includes(name))
      .filter(
        (name) =>
          !ADDED_FUNCTIONS.includes(name) && !CHANGED_38_1.includes(name) && !METRICS_38_3.includes(name),
      );
    expect(changed.sort()).toEqual([
      "chat_member_names",
      "is_space_owner",
      "my_worker_invites",
      "owned_spaces",
      "space_person_name",
    ]);
    // The new ones are new, the changed ones existed.
    for (const name of ADDED_FUNCTIONS) {
      expect(byName(functionsBefore, name), name).toEqual([]);
      expect(byName(functionsAfter, name).length, name).toBe(1);
    }
    for (const name of CHANGED_38_1) expect(byName(functionsBefore, name).length, name).toBe(1);
  });

  it("finds a function that lets the wrong account through", async () => {
    const [old] = byName(functionsBefore, "has_permission");
    const leaky = old!.definition.replace("_owner = auth.uid()", "true");
    expect(leaky).not.toBe(old!.definition);
    const { differences } = await compareFunction(
      db,
      session,
      { ...old!, definition: leaky },
      () => [
        {
          sql: `select public.has_permission($1, 'pipeline', 'update') as v`,
          params: [ids.ownerA],
        },
      ],
      personas,
      HEADERS,
      () => "role",
      known,
    );
    expect(differences.join("\n")).toContain("workerView");
    expect(differences.join("\n")).toContain("ownerB");
  });

  it("every rewritten function answers the same for every account and header", async () => {
    const differences: string[] = [];
    const uniform: string[] = [];
    let spent = 0;
    for (const probe of FUNCTION_PROBES) {
      if (spent > ERROR_BUDGET) {
        await db.close();
        await buildMatrix();
        await readContext();
        spent = 0;
      }
      const [old] = byName(functionsBefore, probe.name);
      expect(old, probe.name).toBeDefined();
      // A function the API roles may not execute runs only inside other
      // security definer functions: called with the session claims. A
      // trigger fires on the statement of a signed-in account.
      const mode = (persona: Persona): CallMode => {
        const role = persona.uid === null ? "anon" : "authenticated";
        if (probe.as === "claims") return "claims";
        if (probe.trigger) return persona.uid === null ? "skip" : "role";
        if (old!.executors.includes(role)) return "role";
        if (!old!.executors.includes("authenticated")) return "claims";
        return "skip";
      };
      const result = await compareFunction(
        db,
        session,
        old!,
        (persona) => probe.calls(context(persona)),
        personas,
        HEADERS,
        mode,
        known,
      );
      spent += result.errors;
      differences.push(...result.differences);
      if (new Set(result.answers).size < 2) uniform.push(probe.name);
    }
    expect(differences).toEqual([]);
    // The calls reach the owner's branch: some account gets another answer.
    expect(uniform).toEqual([]);
  }, 900_000);

  it("no function compares the owner with auth.uid() any more, except the listed ones", async () => {
    await asServer();
    const list = await rows<{ table: string; columns: string[] }>(
      `select c.relname::text as table, array_agg(a.attname::text) as columns
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
       where n.nspname = 'public' and c.relkind in ('r', 'v')
       group by c.relname`,
    );
    const columns = new Map(list.map((r) => [r.table, r.columns]));
    const args = await rows<{ name: string; args: string[] | null }>(
      `select p.proname::text as name, p.proargnames::text[] as args
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`,
    );
    const params = new Map(args.map((a) => [a.name, a.args ?? []]));
    const facts: SchemaFacts = {
      columns: (t) => columns.get(t),
      paramName: (fn, i) => params.get(fn)?.[i],
    };
    const fns = await rows<{ name: string; source: string; triggerTables: string[] }>(
      `select p.proname::text as name, p.prosrc as source,
              array(select distinct t.tgrelid::regclass::text from pg_trigger t where t.tgfoid = p.oid)
                as "triggerTables"
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosrc like '%auth.uid()%'`,
    );
    const left = fns
      .filter((f) =>
        classifyFunction(
          { ...f, triggerTables: f.triggerTables.map((t) => t.replace(/^public\./, "")) },
          facts,
        ).some((o) => o.role === "space"),
      )
      .map((f) => f.name)
      .sort();
    // Each one says why in scripts/owner-rewrite/functions.ts (kept: the person, not the space).
    const explained = left.filter(
      (name) => FUNCTION_NOTES[name]?.kept || FUNCTION_NOTES[name]?.person,
    );
    expect(left.filter((name) => !explained.includes(name))).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
// 38.1: added companies. owned_spaces() / is_space_owner() now read the owner
// membership (compared above with their hand-written form); the existing
// functions 38.1 changed outside the 37.3 list answer as before for every
// account of the matrix, which has no added company.
// -----------------------------------------------------------------------------

describe("38.1: the functions it changed answer as before for every account", () => {
  const SINCE = "now() - interval '400 days'";
  const probes: Record<string, (p: Persona) => Array<{ sql: string; params?: unknown[] }>> = {
    current_workspace_id: () => [{ sql: `select public.current_workspace_id() as v` }],
    account_has_add_on: () =>
      [ids.ownerA, ids.ownerB, FORGED].map((space) => ({
        sql: `select public.account_has_add_on($1, 'no_branding') as v`,
        params: [space],
      })),
    contact_email_lookups_limit_of: () =>
      [ids.ownerA, ids.ownerB, FORGED].map((space) => ({
        sql: `select public.contact_email_lookups_limit_of($1) as v`,
        params: [space],
      })),
    plan_allows_mcp: () =>
      [ids.ownerA, ids.ownerB, FORGED].map((space) => ({
        sql: `select public.plan_allows_mcp($1) as v`,
        params: [space],
      })),
    scheduler_types_limit_of: () =>
      [ids.ownerA, ids.ownerB, FORGED].map((space) => ({
        sql: `select public.scheduler_types_limit_of($1) as v`,
        params: [space],
      })),
    workspace_read_only: () =>
      [ids.ownerA, ids.ownerB, ids.workerOwn, FORGED].map((space) => ({
        sql: `select public.workspace_read_only($1) as v`,
        params: [space],
      })),
    jarvis_space_month_spend: () =>
      [ids.ownerA, ids.ownerB, ids.workerOwn].map((space) => ({
        sql: `select public.jarvis_space_month_spend($1, ${SINCE}) as v`,
        params: [space],
      })),
    jarvis_space_calls: (p) =>
      [ids.ownerA, ids.ownerB].map((space) => ({
        sql: `select public.jarvis_space_calls($1, $2, ${SINCE}) as v`,
        params: [p.uid ?? ids.ownerA, space],
      })),
    metric_users: () => [
      { sql: `select cardinality(public.metric_users('Europe/Prague', true, '{}')) as v` },
      { sql: `select cardinality(public.metric_users('Europe/Prague', false, '{}')) as v` },
    ],
    admin_set_app_setting: () => [
      { sql: `select public.admin_set_app_setting('ai_caps', '{}'::jsonb) as v` },
    ],
    plan_catalog_plan_ok: () => [
      {
        sql: `select public.plan_catalog_plan_ok(p) as v
              from public.plan_catalog_versions v cross join lateral jsonb_array_elements(v.payload) p
              where v.status = 'published' order by p ->> 'key'`,
      },
    ],
  };

  it("has a probe for each one", () => {
    expect(Object.keys(probes).sort()).toEqual([...CHANGED_38_1].sort());
  });

  it("every one answers the same as its snapshot", async () => {
    const known = await knownIds(session);
    const differences: string[] = [];
    for (const name of CHANGED_38_1) {
      const [old] = byName(functionsBefore, name);
      expect(old, name).toBeDefined();
      const mode = (persona: Persona): CallMode => {
        const role = persona.uid === null ? "anon" : "authenticated";
        if (old!.executors.includes(role)) return "role";
        if (!old!.executors.includes("authenticated")) return "claims";
        return "skip";
      };
      const result = await compareFunction(
        db,
        session,
        old!,
        (persona) => probes[name]!(persona),
        personas,
        HEADERS,
        mode,
        known,
      );
      differences.push(...result.differences);
    }
    expect(differences).toEqual([]);
  }, 300_000);
});

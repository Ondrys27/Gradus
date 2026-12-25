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
// the owner with auth.uid() any more; 37.3 (functions) extends it.

import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  columnRole,
  SPACE_BUCKETS,
  type SchemaFacts,
} from "../../../scripts/owner-rewrite/classify";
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
import {
  buildShadows,
  compareExpressions,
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
    expect(differences).toEqual([]);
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
    // Nothing else is gone or new.
    expect([...policiesAfter.keys()].sort()).toEqual([...policiesBefore.keys()].sort());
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

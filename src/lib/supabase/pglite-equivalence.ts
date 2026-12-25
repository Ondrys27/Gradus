/**
 * Equivalence of row level security before and after a rewrite (37.1, path B
 * of docs/vic-firem.md). The owner check `auth.uid() = user_id` is replaced
 * by `owned_spaces()` / `is_space_owner()` in 37.2 (policies) and 37.3
 * (functions); this harness proves for a matrix of accounts and
 * x-gradus-space headers that every rewritten policy lets the same rows
 * through and every rewritten function answers the same.
 *
 * - Policies are compared one by one against a snapshot of pg_policies taken
 *   before the first migration of the rewrite. Each USING and WITH CHECK
 *   expression is evaluated, as the account and its role, over a copy of the
 *   table's rows (no row level security on the copy, so the expression alone
 *   decides; its subqueries still read the real tables under their policies).
 * - Functions are compared as two SQL expressions evaluated for every account
 *   and header; an old definition from the snapshot can be installed into the
 *   schema eq_old for that.
 *
 * Test code only: nothing in the application imports it.
 */
import type { PGlite } from "@electric-sql/pglite";
import type { PgSession } from "./pglite-harness";

export type PolicySnapshot = {
  schemaname: string;
  tablename: string;
  policyname: string;
  permissive: string;
  roles: string[];
  cmd: string;
  qual: string | null;
  with_check: string | null;
};

export const policyKey = (p: Pick<PolicySnapshot, "schemaname" | "tablename" | "policyname">) =>
  `${p.schemaname}.${p.tablename}.${p.policyname}`;

export async function snapshotPolicies(session: PgSession): Promise<Map<string, PolicySnapshot>> {
  await session.asServer();
  const list = await session.rows<PolicySnapshot>(
    `select schemaname::text, tablename::text, policyname::text, permissive, roles::text[] as roles,
            cmd, qual, with_check
     from pg_policies order by schemaname, tablename, policyname`,
  );
  return new Map(list.map((p) => [policyKey(p), p]));
}

export type FunctionSnapshot = {
  /** `name(identity arguments)` */
  signature: string;
  definition: string;
  /** The API roles that may execute it (anon, authenticated, service_role). */
  executors: string[];
};

/** Every plain function of the public schema, by `name(identity arguments)`. */
export async function snapshotFunctions(
  session: PgSession,
): Promise<Map<string, FunctionSnapshot>> {
  await session.asServer();
  const list = await session.rows<FunctionSnapshot>(
    `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as signature,
            pg_get_functiondef(p.oid) as definition,
            array(select r from unnest(array['anon', 'authenticated', 'service_role']) r
                  where has_function_privilege(r, p.oid, 'execute')) as executors
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
     order by 1`,
  );
  return new Map(list.map((f) => [f.signature, f]));
}

/**
 * Installs a snapshot function as eq_old.<name> with the grants it had, so a
 * test can call the old function next to the current public one. Its body
 * still calls the current versions of the other public functions.
 */
export async function installSnapshotFunction(db: PGlite, fn: FunctionSnapshot): Promise<void> {
  await db.exec(`reset role; create schema if not exists eq_old;
    grant usage on schema eq_old to anon, authenticated, service_role;`);
  const renamed = fn.definition.replace(
    /^CREATE OR REPLACE FUNCTION public\./m,
    "CREATE OR REPLACE FUNCTION eq_old.",
  );
  if (renamed === fn.definition) throw new Error(`${fn.signature}: not a public function`);
  await db.exec(renamed);
  await db.exec(`revoke all on function eq_old.${fn.signature} from public`);
  for (const role of fn.executors) {
    await db.exec(`grant execute on function eq_old.${fn.signature} to ${role}`);
  }
}

/** An account of the matrix; uid null = no session (the anon key). */
export type Persona = { name: string; uid: string | null };

/** What the app sends as x-gradus-space, per account; undefined = no header. */
export type HeaderCase = { name: string; value: (persona: Persona) => string | undefined };

async function signIn(session: PgSession, persona: Persona, header: string | undefined) {
  if (persona.uid === null) await session.asAnon(header);
  else await session.asUser(persona.uid, header);
}

const shadowName = (schema: string, table: string) => `eq_shadow."${schema}__${table}"`;

/**
 * Copies the rows of every table that has a policy into eq_shadow, each with
 * a row key (_eq_key). Call again after changing the seed.
 */
export async function buildShadows(db: PGlite, session: PgSession): Promise<void> {
  await session.asServer();
  await db.exec(`drop schema if exists eq_shadow cascade; create schema eq_shadow;
    grant usage on schema eq_shadow to anon, authenticated;`);
  const tables = await session.rows<{ schemaname: string; tablename: string }>(
    `select distinct schemaname::text, tablename::text from pg_policies`,
  );
  for (const { schemaname, tablename } of tables) {
    await db.exec(
      `create table ${shadowName(schemaname, tablename)} as
         select (row_number() over ())::int as _eq_key, t.* from "${schemaname}"."${tablename}" t;
       grant select on ${shadowName(schemaname, tablename)} to anon, authenticated;`,
    );
  }
}

/**
 * The row keys of the shadow copy for which the expression is true, as the
 * persona, or the error code the expression raises.
 */
async function rowsPassing(
  session: PgSession,
  policy: PolicySnapshot,
  expression: string,
): Promise<string> {
  const sql = `select coalesce(array_agg(_eq_key order by _eq_key) filter (where (${expression})), '{}')::int[] as keys
               from ${shadowName(policy.schemaname, policy.tablename)} as "${policy.tablename}"`;
  try {
    const [row] = await session.rows<{ keys: number[] }>(sql);
    return `[${(row?.keys ?? []).join(",")}]`;
  } catch (error) {
    return `error:${(error as { code?: string }).code ?? "unknown"}`;
  }
}

/** Error codes that mean the harness could not read the expression (not a policy outcome). */
export const HARNESS_ERRORS = new Set(["42703", "42P01", "42601", "42883", "unknown"]);

/**
 * What the policy decides for the persona: which rows it may see (USING) and
 * which row values it may write (WITH CHECK, or USING where Postgres uses it
 * for the check). "n/a" when the policy does not apply to the persona's role
 * or command.
 */
export async function evaluatePolicy(
  session: PgSession,
  policy: PolicySnapshot,
  persona: Persona,
  header: string | undefined,
): Promise<{ using: string; check: string }> {
  const role = persona.uid === null ? "anon" : "authenticated";
  if (!policy.roles.includes("public") && !policy.roles.includes(role)) {
    return { using: "n/a", check: "n/a" };
  }
  await signIn(session, persona, header);
  try {
    const usesUsing = policy.cmd !== "INSERT";
    const usesCheck = policy.cmd === "INSERT" || policy.cmd === "UPDATE" || policy.cmd === "ALL";
    const using =
      usesUsing && policy.qual ? await rowsPassing(session, policy, policy.qual) : "n/a";
    const checkExpression = policy.with_check ?? (policy.cmd === "INSERT" ? null : policy.qual);
    const check =
      usesCheck && checkExpression ? await rowsPassing(session, policy, checkExpression) : "n/a";
    return { using, check };
  } finally {
    await session.asServer();
  }
}

const shape = (p: PolicySnapshot) =>
  JSON.stringify([p.permissive, [...p.roles].sort(), p.cmd, p.qual, p.with_check]);

/**
 * Every difference between the old and the new policies for the matrix:
 * policies that appeared or disappeared, and changed policies whose outcome
 * differs for some persona and header. Unchanged policies are skipped.
 */
export async function comparePolicies(
  session: PgSession,
  before: Map<string, PolicySnapshot>,
  after: Map<string, PolicySnapshot>,
  personas: Persona[],
  headers: HeaderCase[],
): Promise<{ compared: string[]; differences: string[] }> {
  const differences: string[] = [];
  const compared: string[] = [];
  for (const key of before.keys()) if (!after.has(key)) differences.push(`${key}: removed`);
  for (const [key, next] of after) {
    const old = before.get(key);
    if (!old) {
      differences.push(`${key}: added`);
      continue;
    }
    if (shape(old) === shape(next)) continue;
    compared.push(key);
    for (const persona of personas) {
      for (const header of headers) {
        const value = header.value(persona);
        const was = await evaluatePolicy(session, old, persona, value);
        const now = await evaluatePolicy(session, next, persona, value);
        if (was.using !== now.using)
          differences.push(
            `${key} ${persona.name}/${header.name} using: ${was.using} → ${now.using}`,
          );
        if (was.check !== now.check)
          differences.push(
            `${key} ${persona.name}/${header.name} check: ${was.check} → ${now.check}`,
          );
      }
    }
  }
  return { compared, differences };
}

/**
 * Two SQL expressions (with $1… parameters) that must answer the same for
 * every persona, header and parameter set. An error counts as an answer
 * (its code), so a refusal must match a refusal.
 */
export async function compareExpressions(
  session: PgSession,
  check: { label: string; oldSql: string; newSql: string; params?: unknown[][] },
  personas: Persona[],
  headers: HeaderCase[],
): Promise<string[]> {
  const answer = async (sql: string, params: unknown[]) => {
    try {
      const [row] = await session.rows<{ v: unknown }>(`select to_jsonb(${sql}) as v`, params);
      return JSON.stringify(row?.v ?? null);
    } catch (error) {
      return `error:${(error as { code?: string }).code ?? "unknown"}`;
    }
  };
  const differences: string[] = [];
  for (const persona of personas) {
    for (const header of headers) {
      for (const params of check.params ?? [[]]) {
        await signIn(session, persona, header.value(persona));
        const was = await answer(check.oldSql, params);
        const now = await answer(check.newSql, params);
        await session.asServer();
        if (was !== now) {
          differences.push(
            `${check.label} ${persona.name}/${header.name} ${JSON.stringify(params)}: ${was} → ${now}`,
          );
        }
      }
    }
  }
  return differences;
}

/** The part of pg_get_functiondef before the body: name, arguments, result, language, volatility, security, settings. */
export const functionHeader = (definition: string) =>
  definition.slice(0, definition.indexOf("AS $function$")).trim();

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** Every uuid the seed made (ids of all public tables and accounts): anything else in an answer is new. */
export async function knownIds(session: PgSession): Promise<Set<string>> {
  await session.asServer();
  const tables = await session.rows<{ table: string }>(
    `select c.relname::text as table from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     join pg_attribute a on a.attrelid = c.oid and a.attname = 'id' and a.atttypid = 'uuid'::regtype
     where n.nspname = 'public' and c.relkind = 'r'`,
  );
  const ids = new Set<string>();
  for (const { table } of tables) {
    for (const { id } of await session.rows<{ id: string }>(
      `select id::text from public."${table}"`,
    )) {
      ids.add(id);
    }
  }
  for (const { id } of await session.rows<{ id: string }>(`select id::text from auth.users`))
    ids.add(id);
  return ids;
}

export type FunctionCall = { sql: string; params?: unknown[]; after?: string };

/**
 * How a persona calls a function: as its API role (anon / authenticated),
 * only with its session claims while the role stays the owner (a function
 * the API roles may not execute runs only inside other security definer
 * functions), or not at all.
 */
export type CallMode = "role" | "claims" | "skip";

/** Answers and the errors among them (each error costs PGlite stack, see compareFunction). */
export type Answer = { value: string; error: boolean };

/**
 * What a call answers for the persona and header, inside a savepoint that is
 * rolled back: the rows (or the error code and message) and what `after`
 * reads as the server once the call went through. Ids the seed did not make
 * become "<new>", so two runs that each insert a row compare equal.
 */
async function answer(
  db: PGlite,
  session: PgSession,
  persona: Persona,
  header: string | undefined,
  mode: CallMode,
  probe: FunctionCall,
  known: Set<string>,
): Promise<Answer> {
  await db.exec(`savepoint eq_probe`);
  let value: string;
  let error = false;
  try {
    if (mode === "role") {
      await signIn(session, persona, header);
    } else {
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [persona.uid ?? ""]);
      await db.query(`select set_config('request.headers', $1, false)`, [
        JSON.stringify(header === undefined ? {} : { "x-gradus-space": header }),
      ]);
    }
    try {
      const { rows } = await db.query(probe.sql, (probe.params ?? []) as never);
      value = JSON.stringify(rows);
      if (probe.after) {
        await session.asServer();
        value += ` after ${JSON.stringify((await db.query(probe.after)).rows)}`;
      }
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string };
      value = `error:${code ?? "unknown"}:${message ?? ""}`;
      error = true;
    }
  } finally {
    await db.exec(`rollback to savepoint eq_probe; release savepoint eq_probe`);
  }
  return { value: value.replace(UUID, (id) => (known.has(id) ? id : "<new>")), error };
}

/**
 * Runs the calls for every persona and header with the current definition of
 * a function and, in the same transaction (same now()), with its definition
 * from the snapshot; everything is rolled back. Returns the differences,
 * every answer of the current definition (to see that the calls tell the
 * accounts apart) and how many calls failed: PGlite loses a little stack on
 * every error, about 3 000 of them end the instance, so the caller opens a
 * fresh one in time.
 */
export async function compareFunction(
  db: PGlite,
  session: PgSession,
  old: FunctionSnapshot,
  calls: (persona: Persona) => FunctionCall[],
  personas: Persona[],
  headers: HeaderCase[],
  mode: (persona: Persona) => CallMode,
  known: Set<string>,
): Promise<{ differences: string[]; answers: string[]; errors: number }> {
  await session.asServer();
  let errors = 0;
  const runAll = async () => {
    const out: Array<{ key: string; value: string }> = [];
    for (const persona of personas) {
      const how = mode(persona);
      if (how === "skip") continue;
      for (const header of headers) {
        for (const [i, probe] of calls(persona).entries()) {
          const a = await answer(db, session, persona, header.value(persona), how, probe, known);
          if (a.error) errors += 1;
          out.push({ key: `${persona.name}/${header.name} #${i}`, value: a.value });
        }
      }
    }
    return out;
  };
  await db.exec(`begin`);
  try {
    const now = await runAll();
    await db.exec(old.definition);
    const was = await runAll();
    const differences = now
      .map((n, i) => ({ n, w: was[i]! }))
      .filter(({ n, w }) => n.value !== w.value)
      .map(
        ({ n, w }) =>
          `${old.signature} ${n.key}: ${w.value.slice(0, 300)} → ${n.value.slice(0, 300)}`,
      );
    return { differences, answers: now.map((n) => n.value), errors };
  } finally {
    await db.exec(`rollback`);
    await session.asServer();
  }
}

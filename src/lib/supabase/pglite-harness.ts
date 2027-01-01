/**
 * The in-process database of the schema tests (PGlite) with the Supabase
 * stubs the migrations need, the sign-in helpers and the generic seed of
 * every table with row level security. Shared by spaces-schema.test.ts, the
 * owner equivalence test (37.1) and scripts/owner-rewrite.ts.
 *
 * Test and script code only: nothing in the application imports it.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGLITE_EXTENSIONS } from "./pglite-extensions";

export const MIGRATIONS_DIR = path.resolve(__dirname, "../../../supabase/migrations");

export const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}',
  created_at timestamptz not null default now()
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

/** Every migration file name, in the order Supabase applies them. */
export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** A fresh database with the Supabase stubs and no migration yet. */
export async function openStubbedDb(): Promise<PGlite> {
  const db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  return db;
}

export async function applyMigrations(db: PGlite, files: string[]): Promise<void> {
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
}

export type Row = Record<string, unknown>;

export type RightsSpec = "all" | Array<[string, string]>;

/** Query and sign-in helpers bound to a database (read lazily, so it may be opened later). */
export function pgSession(getDb: () => PGlite) {
  async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
    return (await getDb().query<T>(sql, params as never)).rows;
  }
  async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
    return (await rows<T>(sql, params))[0] as T;
  }
  /** Signs in as uid; `space` is what the app would send as x-gradus-space. */
  async function asUser(uid: string, space?: string) {
    const db = getDb();
    const headers = JSON.stringify(space === undefined ? {} : { "x-gradus-space": space });
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
    await db.query(`select set_config('request.headers', $1, false)`, [headers]);
    await db.exec(`set role authenticated`);
  }
  /** No session at all, as the anon key would call. */
  async function asAnon(space?: string) {
    const db = getDb();
    const headers = JSON.stringify(space === undefined ? {} : { "x-gradus-space": space });
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    await db.query(`select set_config('request.headers', $1, false)`, [headers]);
    await db.exec(`set role anon`);
  }
  async function asServer() {
    await getDb().exec(
      `reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.headers', '', false);`,
    );
  }
  async function createAuthUser(metadata: Row = {}) {
    const { id } = await one<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
      [`${crypto.randomUUID()}@example.com`, JSON.stringify(metadata)],
    );
    await getDb().query(`select initialize_user($1, 'cs')`, [id]);
    return id;
  }
  /** A worker record of `owner` for `account`, with every right of the catalog or the listed ones. */
  async function hire(
    owner: string,
    account: string,
    rights: RightsSpec = "all",
    status: "active" | "inactive" = "active",
  ) {
    const db = getDb();
    await asServer();
    const { id } = await one<{ id: string }>(
      `insert into workers (owner_id, user_id, name, status) values ($1, $2, 'Member', $3) returning id`,
      [owner, account, status],
    );
    if (rights === "all") {
      await db.query(
        `insert into worker_permission_grants (owner_id, worker_id, section, action, allowed)
         select $1, $2, c.section, c.action, true from permission_catalog() c
         on conflict (worker_id, section, action) do update set allowed = true`,
        [owner, id],
      );
    } else {
      for (const [section, action] of rights) {
        await db.query(
          `insert into worker_permission_grants (owner_id, worker_id, section, action, allowed)
           values ($1, $2, $3, $4, true)
           on conflict (worker_id, section, action) do update set allowed = true`,
          [owner, id, section, action],
        );
      }
    }
    return id;
  }
  return { rows, one, asUser, asAnon, asServer, createAuthUser, hire };
}

export type PgSession = ReturnType<typeof pgSession>;

// -----------------------------------------------------------------------------
// The generic seed: one row of a space in every table with row level security
// -----------------------------------------------------------------------------

type Column = {
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: string;
  column_default: string | null;
  is_generated: string;
  identity_generation: string | null;
};

export const OWNER_COLUMNS = ["user_id", "owner_id", "space_id"] as const;

/** One row per account, made with the account: the sweep reads the existing one. */
export const ONE_PER_ACCOUNT = new Set(["profiles", "subscriptions", "user_settings"]);

/** A literal that fits a column of this type. */
async function sampleValue(session: PgSession, column: Column): Promise<string> {
  if (column.data_type === "ARRAY") return `'{}'`;
  if (column.data_type === "USER-DEFINED") {
    const label = await session.rows<{ enumlabel: string }>(
      `select e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
       where t.typname = $1 order by e.enumsortorder limit 1`,
      [column.udt_name],
    );
    if (label[0]) return `'${label[0].enumlabel.replace(/'/g, "''")}'::public.${column.udt_name}`;
    return `null`;
  }
  switch (column.udt_name) {
    case "uuid":
      return "gen_random_uuid()";
    case "text":
    case "varchar":
    case "bpchar":
    case "citext":
      return `'x'`;
    case "int2":
    case "int4":
    case "int8":
    case "numeric":
    case "float4":
    case "float8":
      return "1";
    case "bool":
      return "false";
    case "json":
    case "jsonb":
      return `'{}'`;
    case "timestamptz":
    case "timestamp":
      return "now()";
    case "date":
      return "current_date";
    case "time":
    case "timetz":
      return `'00:00'`;
    case "interval":
      return `'1 hour'`;
    case "bytea":
      return `'\\x00'`;
    case "tsvector":
      return `''`;
    case "inet":
      return `'127.0.0.1'`;
    default:
      return `null`;
  }
}

export type Target = {
  table: string;
  ownerColumn: string;
  /**
   * The table names the account in user_id besides the space in ownerColumn
   * (workers, memberships): the person's own rows of a company are theirs to
   * read (CLAUDE.md, tables of workers), so the sweep leaves them out.
   */
  personal: boolean;
  /**
   * The row of space `owner`; `extra` sets further columns (literals), for
   * example the people a row names.
   */
  insertSql: (owner: string, extra?: Record<string, string>) => string;
};

/** Every (table, owner column) pair of the public tables with row level security. */
export async function sweepTargets(session: PgSession): Promise<Target[]> {
  await session.asServer();
  const tables = await session.rows<{ table_name: string }>(
    `select c.relname as table_name from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
     order by c.relname`,
  );
  const targets: Target[] = [];
  for (const { table_name: table } of tables) {
    const columns = await session.rows<Column>(
      `select column_name, data_type, udt_name, is_nullable, column_default, is_generated, identity_generation
       from information_schema.columns where table_schema = 'public' and table_name = $1
       order by ordinal_position`,
      [table],
    );
    const names = columns.map((c) => c.column_name);
    // Every owner column of the table: workers is the account's (user_id) and
    // the company's (owner_id), memberships the account's and the space's.
    const ownerColumns: string[] = OWNER_COLUMNS.filter((name) => names.includes(name));
    if (!ownerColumns.length && table === "profiles") ownerColumns.push("id");
    for (const ownerColumn of ownerColumns) {
      const filled: Array<[string, string]> = [];
      for (const column of columns) {
        if (column.column_name === ownerColumn) continue;
        if (column.is_generated === "ALWAYS" || column.identity_generation === "ALWAYS") continue;
        // A default of the signed-in account is null for the seed, so it is filled too.
        const sessionDefault = column.column_default?.includes("auth.uid()") ?? false;
        if (column.is_nullable === "YES" || (column.column_default !== null && !sessionDefault))
          continue;
        filled.push([column.column_name, await sampleValue(session, column)]);
      }
      targets.push({
        table,
        ownerColumn,
        personal: ownerColumn !== "user_id" && names.includes("user_id"),
        insertSql: (owner, extra = {}) => {
          const values = new Map<string, string>(filled);
          for (const [name, value] of Object.entries(extra)) {
            if (name !== ownerColumn && names.includes(name)) values.set(name, value);
          }
          const cols = [ownerColumn, ...values.keys()].map((c) => `"${c}"`).join(", ");
          const literals = [`'${owner}'::uuid`, ...values.values()].join(", ");
          return `insert into public."${table}" (${cols}) values (${literals})`;
        },
      });
    }
  }
  return targets;
}

/**
 * A throw-away database only: drops every check constraint of the public
 * schema, so the generic seed fits any table whatever its rules look like.
 */
export async function dropCheckConstraints(session: PgSession, db: PGlite): Promise<void> {
  await session.asServer();
  const checks = await session.rows<{ table_name: string; conname: string }>(
    `select c.relname as table_name, k.conname from pg_constraint k
     join pg_class c on c.oid = k.conrelid
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and k.contype = 'c'`,
  );
  for (const { table_name, conname } of checks) {
    await db.exec(`alter table public."${table_name}" drop constraint "${conname}"`);
  }
}

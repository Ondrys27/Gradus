// @vitest-environment node
//
// The contact list for sorting and filtering (36.2) on the real migrations
// (PGlite): the view carries the table's name, what the contact answered in it
// and the owner's name; the cities of a table come with counts and only to
// members of the space.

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
let worker: string;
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
  worker = await createAuthUser();
  stranger = await createAuthUser();
  await asServer();
  await db.query(`update profiles set display_name = 'Majitelka' where id = $1`, [owner]);
  await hire(owner, worker, [["contacts", "view"]]);
}, 120_000);

afterAll(async () => {
  await db?.close();
});


async function setup(space: string, city: string | null, answer?: { field: string; value: unknown }) {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into contacts (user_id, company_name, city, owner_id) values ($1, 'Firma', $2, $1) returning id`,
    [space, city],
  );
  if (answer) {
    await db.query(
      `update contact_table_entries set answers = jsonb_build_object($2::text, $3::text) where contact_id = $1`,
      [id, answer.field, JSON.stringify(answer.value).replace(/^"|"$/g, "")],
    );
  }
  return id;
}

describe("the contact list for sorting and filtering", () => {
  it("carries the table's name, the answers and the owner's name", async () => {
    const table = await one<{ id: string; name: string }>(
      `select id, name from contact_tables where user_id = $1 and system_key = 'unreached'`,
      [owner],
    );
    const field = crypto.randomUUID();
    const id = await setup(owner, "Brno", { field, value: "pizza" });
    const row = await as(owner, () =>
      one<{ table_name: string; answers: Record<string, string>; owner_name: string }>(
        `select table_name, answers, owner_name from contact_list where id = $1`,
        [id],
      ),
    );
    expect(row.table_name).toBe(table.name);
    expect(row.answers[field]).toBe("pizza");
    expect(row.owner_name).toBe("Majitelka");
    // Sorted by a field of the table, in the database.
    const sorted = await as(owner, () =>
      rows<{ id: string }>(
        `select id from contact_list where user_id = $1 order by answers->>$2 desc nulls last`,
        [owner, field],
      ),
    );
    expect(sorted[0].id).toBe(id);
  });

  it("names the owner of a contact given to a worker, and only to members", async () => {
    await asServer();
    const { id } = await one<{ id: string }>(
      `insert into contacts (user_id, company_name, owner_id) values ($1, 'Jeho', $2) returning id`,
      [owner, worker],
    );
    const name = await as(owner, () =>
      one<{ owner_name: string }>(`select owner_name from contact_list where id = $1`, [id]),
    );
    expect(name.owner_name).toBe("Member");
    const outside = await as(stranger, () =>
      one<{ name: string | null }>(`select contact_owner_name($1, $2) as name`, [owner, worker]),
    );
    expect(outside.name).toBeNull();
  });

  it("counts the cities in a table and shows nothing to a stranger", async () => {
    await setup(owner, "Praha");
    await setup(owner, "Praha");
    await setup(owner, "  ");
    await setup(owner, null);
    const cities = await as(owner, () =>
      rows<{ city: string; contacts: number }>(`select * from contact_city_counts($1)`, [owner]),
    );
    expect(cities.map((row) => row.city)).not.toContain("  ");
    expect(Number(cities.find((row) => row.city === "Praha")?.contacts)).toBe(2);
    const other = await as(stranger, () =>
      rows(`select * from contact_city_counts($1)`, [owner]),
    );
    expect(other).toEqual([]);
  });
});

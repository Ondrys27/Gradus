// @vitest-environment node
//
// Price lists (36.3) on the real migrations (PGlite): who reads and writes
// them (the owner always, a worker reads by default and writes only with
// "price_lists: update", strangers never), the owner of an item stays the
// owner of its list, and the limits and tidy-up of the guards.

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
let reader: string; // default: reads
let writer: string; // price_lists: view + update
let blocked: string; // price_lists switched off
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
}

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  // The very first account owns the application; the lists are about the next ones.
  await createAuthUser();
  owner = await createAuthUser();
  reader = await createAuthUser();
  writer = await createAuthUser();
  blocked = await createAuthUser();
  stranger = await createAuthUser();
  await hire(owner, reader, []);
  await hire(owner, writer, [
    ["price_lists", "view"],
    ["price_lists", "update"],
  ]);
  await hire(owner, blocked, []);
  await db.query(
    `insert into worker_permission_grants (owner_id, worker_id, section, action, allowed)
     select $1, w.id, 'price_lists', 'view', false from workers w where w.user_id = $2`,
    [owner, blocked],
  );
}, 120_000);

afterAll(async () => {
  await db.close();
});

describe("price lists", () => {
  let listId: string;
  let itemId: string;

  it("the owner makes a list and items; text is tidied", async () => {
    await as(owner, async () => {
      const list = await one<{ id: string; name: string }>(
        `insert into price_lists (user_id, name, currency) values ($1, '  Servis   oken ', 'EUR') returning id, name`,
        [owner],
      );
      listId = list.id;
      expect(list.name).toBe("Servis oken");
      const item = await one<{ id: string; code: string | null; unit: string }>(
        `insert into price_list_items (user_id, price_list_id, name, unit_price, vat_rate, code)
         values ($1, $2, 'Výměna okna', 1200.5, 21, '  ') returning id, code, unit`,
        [owner, listId],
      );
      itemId = item.id;
      expect(item.code).toBeNull();
      expect(item.unit).toBe("ks");
    });
  });

  it("a worker reads by default, but cannot write", async () => {
    await as(
      reader,
      async () => {
        expect((await rows(`select 1 from price_lists where user_id = $1`, [owner])).length).toBe(1);
        expect((await rows(`select 1 from price_list_items where user_id = $1`, [owner])).length).toBe(1);
        await expect(
          db.query(`insert into price_lists (user_id, name) values ($1, 'x')`, [owner]),
        ).rejects.toThrow();
        const changed = await db.query(`update price_list_items set unit_price = 1 where id = $1`, [itemId]);
        expect(changed.affectedRows).toBe(0);
        const removed = await db.query(`delete from price_lists where id = $1`, [listId]);
        expect(removed.affectedRows).toBe(0);
      },
      owner,
    );
  });

  it("a worker with update writes; one with the section off sees nothing", async () => {
    await as(
      writer,
      async () => {
        await db.query(
          `insert into price_list_items (user_id, price_list_id, name) values ($1, $2, 'Montáž')`,
          [owner, listId],
        );
        const changed = await db.query(`update price_list_items set unit_price = 99 where id = $1`, [itemId]);
        expect(changed.affectedRows).toBe(1);
      },
      owner,
    );
    await as(
      blocked,
      async () => {
        expect((await rows(`select 1 from price_lists where user_id = $1`, [owner])).length).toBe(0);
      },
      owner,
    );
  });

  it("a stranger sees and changes nothing", async () => {
    await as(
      stranger,
      async () => {
        expect((await rows(`select 1 from price_lists`)).length).toBe(0);
        expect((await rows(`select 1 from price_list_items`)).length).toBe(0);
        await expect(
          db.query(`insert into price_lists (user_id, name) values ($1, 'x')`, [owner]),
        ).rejects.toThrow();
      },
      owner,
    );
  });

  it("an item moves between lists of the same space only", async () => {
    await as(owner, async () => {
      const second = await one<{ id: string }>(
        `insert into price_lists (user_id, name) values ($1, 'Dronová reklama') returning id`,
        [owner],
      );
      await db.query(`update price_list_items set price_list_id = $1 where id = $2`, [second.id, itemId]);
    });
    // A list of another space is no target: the foreign key refuses it.
    await asServer();
    const other = await one<{ id: string }>(
      `insert into price_lists (user_id, name) values ($1, 'Cizí') returning id`,
      [stranger],
    );
    await as(owner, async () => {
      await expect(
        db.query(`update price_list_items set price_list_id = $1 where id = $2`, [other.id, itemId]),
      ).rejects.toThrow();
    });
  });

  it("refuses a bad currency, a negative price and a VAT rate over 100", async () => {
    await as(owner, async () => {
      await expect(
        db.query(`insert into price_lists (user_id, name, currency) values ($1, 'x', 'eur')`, [owner]),
      ).rejects.toThrow();
      await expect(
        db.query(`insert into price_list_items (user_id, price_list_id, name, unit_price) values ($1, $2, 'x', -1)`, [owner, listId]),
      ).rejects.toThrow();
      await expect(
        db.query(`insert into price_list_items (user_id, price_list_id, name, vat_rate) values ($1, $2, 'x', 101)`, [owner, listId]),
      ).rejects.toThrow();
    });
  });

  it("deleting a list removes its items", async () => {
    await as(owner, async () => {
      await db.query(`delete from price_lists where id = $1`, [listId]);
      expect((await rows(`select 1 from price_list_items where price_list_id = $1`, [listId])).length).toBe(0);
    });
  });

  it("the catalog knows the right and the default is to read", async () => {
    const section = await rows(`select action from permission_catalog() where section = 'price_lists' order by action`);
    expect(section.map((row) => row.action)).toEqual(["update", "view"]);
    expect((await one<{ v: boolean }>(`select permission_default('price_lists', 'view') as v`)).v).toBe(true);
    expect((await one<{ v: boolean }>(`select permission_default('price_lists', 'update') as v`)).v).toBe(false);
  });
});

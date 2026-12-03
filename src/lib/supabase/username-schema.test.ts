// @vitest-environment node
//
// A username for every account (step 34.4) on the real migrations (PGlite):
// the database names every new profile from the name or the e-mail, adds a
// number when the name is taken, never a reserved or unsuitable name; the
// rules are the same as src/features/profile/username.ts; existing accounts
// without a name get one before NOT NULL; the first change away from a
// generated name is free; a client cannot take a blocked name, clear it or
// switch the flags on; suggestions; the administration and the search find
// an account by its @username.
//
// The migrations run in two halves: everything before 34.4 first, so accounts
// can exist without a username, then the rest, which fills them in.

import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  generateUsername,
  RESERVED_USERNAMES,
  UNSUITABLE_USERNAME_PARTS,
  UNSUITABLE_USERNAME_WORDS,
  usernameBlocked,
  usernameFit,
  usernameSlug,
} from "@/features/profile/username";
import { PGLITE_EXTENSIONS } from "./pglite-extensions";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../../supabase/migrations");
const FIRST_34_4 = "20270101090000_username_for_everyone.sql";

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
create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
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

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function asServer() {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '', false);`,
  );
}
async function asUser(uid: string) {
  await asServer();
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: uid, aal: "aal1", session_id: crypto.randomUUID() }),
  ]);
  await db.exec(`set role authenticated;`);
}
async function createAuthUser(email: string, meta: Record<string, string> = {}) {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ locale: "cs", ...meta })],
  );
  return id;
}
async function profileOf(id: string) {
  await asServer();
  return one<{
    username: string | null;
    username_generated: boolean;
    username_notice_pending: boolean;
    username_changed_at: string | null;
  }>(
    `select username, username_generated, username_notice_pending, username_changed_at from profiles where id = $1`,
    [id],
  );
}
async function setUsername(uid: string, name: string | null) {
  await asUser(uid);
  try {
    await db.query(`update profiles set username = $2 where id = $1`, [uid, name]);
  } finally {
    await asServer();
  }
}

const old: Record<string, string> = {};

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const split = files.indexOf(FIRST_34_4);
  expect(split).toBeGreaterThan(0);
  for (const file of files.slice(0, split)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  // Accounts from before 34.4: no username, one with a name, two with the same one.
  old.first = await createAuthUser("prvni@example.com");
  old.named = await createAuthUser("x1@example.com");
  old.twin = await createAuthUser("x2@example.com");
  old.chosen = await createAuthUser("vybrane@example.com");
  await db.query(`update profiles set display_name = 'Věra Stará' where id = any($1)`, [[old.named, old.twin]]);
  await db.query(`update profiles set username = 'moje.jmeno' where id = $1`, [old.chosen]);
  for (const file of files.slice(split)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
});

afterAll(async () => {
  await db?.close();
});

describe("existing accounts", () => {
  it("get a username by the same rule, the oldest the plain one, and a notice", async () => {
    expect(await profileOf(old.first!)).toMatchObject({
      username: "prvni",
      username_generated: true,
      username_notice_pending: true,
      username_changed_at: null,
    });
    expect((await profileOf(old.named!)).username).toBe("vera.stara");
    expect((await profileOf(old.twin!)).username).toBe("vera.stara2");
  });

  it("keep a username they chose, without a notice", async () => {
    expect(await profileOf(old.chosen!)).toMatchObject({
      username: "moje.jmeno",
      username_generated: false,
      username_notice_pending: false,
    });
  });

  it("then the username is required", async () => {
    const { is_nullable } = await one<{ is_nullable: string }>(
      `select is_nullable from information_schema.columns where table_name = 'profiles' and column_name = 'username'`,
    );
    expect(is_nullable).toBe("NO");
    await expect(db.query(`update profiles set username = null where id = $1`, [old.first])).rejects.toThrow(
      /username_required/,
    );
  });
});

describe("a new account", () => {
  it("gets its name from the sign-up's name, without diacritics", async () => {
    const id = await createAuthUser("ondra@example.com", { display_name: "Ondřej Otava" });
    expect(await profileOf(id)).toMatchObject({
      username: "ondrej.otava",
      username_generated: true,
      username_notice_pending: false,
    });
  });

  it("adds a number when the name is taken, in any case", async () => {
    const second = await createAuthUser("ondra2@example.com", { first_name: "Ondřej", last_name: "OTAVA" });
    expect((await profileOf(second)).username).toBe("ondrej.otava2");
    const third = await createAuthUser("ondra3@example.com", { display_name: "Ondrej Otava" });
    expect((await profileOf(third)).username).toBe("ondrej.otava3");
  });

  it("uses the e-mail without a name, without the +tag", async () => {
    const id = await createAuthUser("Jana.Novak+gradus@firma.cz");
    expect((await profileOf(id)).username).toBe("jana.novak");
    const e2e = await createAuthUser("e2e-reg-1@gradus.local");
    expect((await profileOf(e2e)).username).toBe("e2e.reg.1");
  });

  it("never gets a reserved or unsuitable name", async () => {
    const admin = await createAuthUser("admin@firma.cz", { display_name: "Admin" });
    expect((await profileOf(admin)).username).toBe("user");
    const support = await createAuthUser("support@firma.cz", { display_name: "Gradus" });
    expect((await profileOf(support)).username).toBe("user2");
  });

  it("numbers a short name from the start and keeps a long one within 20 characters", async () => {
    const jo = await createAuthUser("j@example.com", { display_name: "Jo" });
    expect((await profileOf(jo)).username).toBe("jo1");
    const long = await createAuthUser("b@example.com", { display_name: "Bartholomew Wolfeschlegelstein" });
    expect((await profileOf(long)).username).toBe("bartholomew.wolfesch");
    const long2 = await createAuthUser("b2@example.com", { display_name: "Bartholomew Wolfeschlegelstein" });
    expect((await profileOf(long2)).username).toBe("bartholomew.wolfesc2");
  });

  it("skips a name somebody left less than 30 days ago", async () => {
    const leaver = await createAuthUser("leaver@example.com", { display_name: "Petr Pan" });
    expect((await profileOf(leaver)).username).toBe("petr.pan");
    await setUsername(leaver, "petr.pan.free"); // the generated one goes freely
    await setUsername(leaver, "petr.pan.next"); // this change reserves petr.pan.free
    const other = await createAuthUser("other@example.com");
    await asServer();
    await expect(
      db.query(`update profiles set username = 'petr.pan.free' where id = $1`, [other]),
    ).rejects.toThrow(/username_reserved/);
    const { username } = await one<{ username: string }>(
      `select username_generate('petr.pan.free', null, $1) as username`,
      [other],
    );
    expect(username).toBe("petr.pan.free2");
  });
});

describe("changing the name", () => {
  it("leaves a generated name freely, then counts the next change", async () => {
    const id = await createAuthUser("zmena@example.com", { display_name: "Eva Malá" });
    expect((await profileOf(id)).username).toBe("eva.mala");
    await setUsername(id, "eva");
    expect(await profileOf(id)).toMatchObject({
      username: "eva",
      username_generated: false,
      username_changed_at: null,
    });
    await asServer();
    expect(await one(`select count(*)::int as n from username_reservations where user_id = $1`, [id])).toEqual({
      n: 0,
    });
    await setUsername(id, "eva.m");
    expect((await profileOf(id)).username_changed_at).not.toBeNull();
    await expect(setUsername(id, "eva.m2")).rejects.toThrow(/username_cooldown/);
  });

  it("refuses a reserved or unsuitable name and an empty one from the client", async () => {
    const id = await createAuthUser("blok@example.com");
    await expect(setUsername(id, "admin")).rejects.toThrow(/username_not_allowed/);
    await expect(setUsername(id, "jan.kokot")).rejects.toThrow(/username_not_allowed/);
    await expect(setUsername(id, null)).rejects.toThrow(/username_required|not-null/);
    expect((await profileOf(id)).username).toBe("blok");
  });

  it("lets the client switch the notice off, never on, and not touch the generated flag", async () => {
    await asUser(old.first!);
    await db.query(
      `update profiles set username_notice_pending = false, username_generated = false where id = $1`,
      [old.first],
    );
    expect(await profileOf(old.first!)).toMatchObject({
      username_notice_pending: false,
      username_generated: true,
    });
    await asUser(old.first!);
    await db.query(`update profiles set username_notice_pending = true where id = $1`, [old.first]);
    expect((await profileOf(old.first!)).username_notice_pending).toBe(false);
  });
});

describe("availability and suggestions", () => {
  it("says a blocked name is not available", async () => {
    const id = await createAuthUser("dostupnost@example.com");
    await asUser(id);
    expect((await one<{ ok: boolean }>(`select username_available('admin') as ok`)).ok).toBe(false);
    expect((await one<{ ok: boolean }>(`select username_available('ondrej.otava') as ok`)).ok).toBe(false);
    expect((await one<{ ok: boolean }>(`select username_available('volne.jmeno') as ok`)).ok).toBe(true);
    await asServer();
  });

  it("suggests three free names, from the person's own name first", async () => {
    const id = await createAuthUser("navrh@example.com", { display_name: "Ondřej Otava" });
    expect((await profileOf(id)).username).toBe("ondrej.otava4");
    await asUser(id);
    const { names } = await one<{ names: string[] }>(`select username_suggestions('ondrej.otava') as names`);
    expect(names).toEqual(["ondrej_otava", "ondrejotava", "ondrej.o"]);
    const { names: numbered } = await one<{ names: string[] }>(`select username_suggestions('vera.stara') as names`);
    expect(numbered).toHaveLength(3);
    for (const name of numbered) {
      expect((await one<{ ok: boolean }>(`select username_available($1) as ok`, [name])).ok).toBe(true);
    }
    await asServer();
  });

  it("suggests nothing to a visitor without an account", async () => {
    await asServer();
    await db.exec(`set role anon;`);
    await expect(db.query(`select username_suggestions('ondrej')`)).rejects.toThrow(/permission denied/);
    await asServer();
  });
});

describe("the same rules as the app", () => {
  it("has the same lists of words", async () => {
    await asServer();
    const words = await rows<{ kind: string; word: string }>(`select kind, word from username_rule_words()`);
    const of = (kind: string) => words.filter((w) => w.kind === kind).map((w) => w.word).sort();
    expect(of("reserved")).toEqual([...RESERVED_USERNAMES].sort());
    expect(of("word")).toEqual([...UNSUITABLE_USERNAME_WORDS].sort());
    expect(of("part")).toEqual([...UNSUITABLE_USERNAME_PARTS].sort());
  });

  it("blocks and slugs the same way", async () => {
    const samples = [
      "Ondřej Otava", "Žofie Šťastná", "Anna-Marie  Nováková", "O'Brien", "  .jan__novák. ",
      "Łukasz Øster", "Jürgen Groß", "maximilian.alexander.von.berg", "Bartholomew Wolfeschlegelstein",
      "admin2", "gradus_1", "jan.debil", "xkokotx", "yoshitaka", "spicak", "grady.smith", "jan.sexton",
      "e2e-reg-1", "", "李",
    ];
    await asServer();
    for (const sample of samples) {
      const sql = await one<{ slug: string; fit: string; blocked: boolean }>(
        `select username_slug($1) as slug, username_fit(username_slug($1)) as fit, username_blocked(username_slug($1)) as blocked`,
        [sample],
      );
      const slug = usernameSlug(sample);
      expect(sql, sample).toEqual({ slug, fit: usernameFit(slug), blocked: usernameBlocked(slug) });
    }
  });

  it("generates what the app would with the same taken names", async () => {
    await asServer();
    const taken = new Set(
      (await rows<{ name: string }>(`select lower(username) as name from profiles`)).map((r) => r.name),
    );
    const reserved = new Set(
      (await rows<{ name: string }>(`select username as name from username_reservations where reserved_until > now()`)).map(
        (r) => r.name,
      ),
    );
    for (const input of [
      { name: "Ondřej Otava", email: null },
      { name: null, email: "jana.novak@firma.cz" },
      { name: "Jo", email: null },
      { name: "Admin", email: "info@x.cz" },
      { name: "Bartholomew Wolfeschlegelstein", email: null },
    ]) {
      const { username } = await one<{ username: string }>(
        `select username_generate($1, $2, null) as username`,
        [input.name, input.email],
      );
      expect(username, JSON.stringify(input)).toBe(
        generateUsername(input, (name) => taken.has(name) || reserved.has(name)),
      );
    }
  });
});

describe("finding by @username", () => {
  it("finds an account in the administration's search", async () => {
    await asServer();
    await db.exec(`set role service_role;`);
    const found = await rows<{ user_id: string }>(
      `select user_id from metric_admin_users('Europe/Prague', '@vera.stara2', 'activity', 50, 0, true, '{}')`,
    );
    expect(found.map((r) => r.user_id)).toEqual([old.twin]);
    await asServer();
  });

  it("finds a worker in the search by their username", async () => {
    await asServer();
    const { id: worker } = await one<{ id: string }>(
      `insert into workers (owner_id, user_id, name, status) values ($1, $2, 'Pracovnice', 'active') returning id`,
      [old.first, old.named],
    );
    await asUser(old.first!);
    const byName = await rows<{ id: string }>(`select id from search_matches('worker', '@vera.st', null, null, 10)`);
    expect(byName.map((r) => r.id)).toEqual([worker]);
    await asServer();
  });
});

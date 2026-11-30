// @vitest-environment node
//
// The chat's costs in the database (step 31.1): 'grady_chat' in app_settings
// changes only through admin_set_app_setting() (the owner or a full admin
// with aal2), its shape is checked and audited; the running summary of a
// conversation and a document's summary are server-written; the plan's
// answers leave the summaries out; a conversation's spend and the chat's
// message costs are server only. Runs every migration in PGlite with the
// same Supabase stubs as grady-models-schema.test.ts.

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
async function asServiceRole() {
  await asServer();
  await db.exec(`set role service_role;`);
}
/** Signs in as `uid`; aal2 with a TOTP step a moment ago unless told otherwise. */
async function asUser(uid: string, aal: "aal1" | "aal2" = "aal2") {
  const now = Math.floor(Date.now() / 1000);
  const amr = [{ method: "password", timestamp: now - 60 }];
  if (aal === "aal2") amr.unshift({ method: "totp", timestamp: now - 30 });
  const claims = JSON.stringify({ sub: uid, aal, session_id: crypto.randomUUID(), amr });
  await asServer();
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await db.exec(`set role authenticated;`);
}
async function createAuthUser() {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, '{"locale":"cs"}') returning id`,
    [`${crypto.randomUUID()}@example.com`],
  );
  return id;
}

const CHAT = {
  attachments: true,
  file_kinds: ["pdf", "docx", "png"],
  max_pages: 20,
  max_chars: 15000,
  max_file_mb: 10,
  attachment_model: "haiku",
  message_cap_usd: 0.05,
  conversation_day_cap_usd: 0.5,
};
const setChat = (value: unknown) =>
  db.query(`select public.admin_set_app_setting('grady_chat', $1::jsonb, null) as old`, [
    JSON.stringify(value),
  ]);

let owner: string;
let user: string;
let stranger: string;

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  owner = await createAuthUser(); // first account = owner
  user = await createAuthUser();
  stranger = await createAuthUser();
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("grady_chat in app_settings", () => {
  it("is refused to a regular user and to the owner without the second factor", async () => {
    await asUser(user);
    await expect(setChat(CHAT)).rejects.toThrow(/admin_required/);
    await asUser(owner, "aal1");
    await expect(setChat(CHAT)).rejects.toThrow(/admin_required/);
    await asServer();
  });

  it("saves for the owner with aal2 and audits from what to what", async () => {
    await asUser(owner);
    expect((await setChat(CHAT)).rows[0]).toEqual({ old: null });
    const next = { ...CHAT, attachments: false, conversation_day_cap_usd: null };
    expect((await setChat(next)).rows[0]).toEqual({ old: CHAT });
    await asServer();
    const audit = await rows<{ detail: Row }>(
      `select detail from admin_audit where target = 'settings.grady_chat' order by id`,
    );
    expect(audit.map((row) => row.detail)).toEqual([
      { key: "grady_chat", from: null, to: CHAT },
      { key: "grady_chat", from: CHAT, to: next },
    ]);
  });

  it("checks the shape and the ranges", async () => {
    await asUser(owner);
    for (const bad of [
      { ...CHAT, extra: 1 },
      { ...CHAT, attachments: "yes" },
      { ...CHAT, file_kinds: "pdf" },
      { ...CHAT, file_kinds: ["PDF!"] },
      { ...CHAT, max_pages: 0 },
      { ...CHAT, max_pages: 2.5 },
      { ...CHAT, max_chars: 100 },
      { ...CHAT, max_file_mb: 11 },
      { ...CHAT, attachment_model: "Haiku 5" },
      { ...CHAT, message_cap_usd: 0 },
      { ...CHAT, message_cap_usd: 6 },
      { ...CHAT, conversation_day_cap_usd: "0.5" },
      { ...CHAT, conversation_day_cap_usd: 1000 },
    ]) {
      await expect(setChat(bad), JSON.stringify(bad).slice(0, 80)).rejects.toThrow(/invalid_value/);
    }
    await asServer();
    await expect(
      db.query(
        `insert into app_settings (key, value) values ('grady_chat', '{"attachments": 1}')
         on conflict (key) do update set value = excluded.value`,
      ),
    ).rejects.toThrow(/app_settings_grady_chat_valid/);
  });
});

describe("the summaries are server-written", () => {
  it("refuses a client's running summary of a conversation, lets it rename it", async () => {
    await asUser(user);
    await expect(
      db.query(
        `insert into jarvis_conversations (user_id, title, history_summary) values ($1, 'x', 'injected')`,
        [user],
      ),
    ).rejects.toThrow(/history_summary_is_server_only/);
    const { id } = await one<{ id: string }>(
      `insert into jarvis_conversations (user_id, title) values ($1, 'Plan') returning id`,
      [user],
    );
    await expect(
      db.query(`update jarvis_conversations set history_summary = 'injected' where id = $1`, [id]),
    ).rejects.toThrow(/history_summary_is_server_only/);
    await expect(
      db.query(`update jarvis_conversations set history_summary_until = now() where id = $1`, [id]),
    ).rejects.toThrow(/history_summary_is_server_only/);
    await db.query(`update jarvis_conversations set title = 'Plan 2', last_message_at = now() where id = $1`, [id]);

    await asServer();
    await db.query(
      `update jarvis_conversations set history_summary = 'The user sells coffee.', history_summary_until = now() where id = $1`,
      [id],
    );
    await asUser(user);
    expect(
      await one(`select title, history_summary from jarvis_conversations where id = $1`, [id]),
    ).toEqual({ title: "Plan 2", history_summary: "The user sells coffee." });
    // Another account sees nothing of it.
    await asUser(stranger);
    expect(await rows(`select id from jarvis_conversations where id = $1`, [id])).toEqual([]);
    await asServer();
  });

  it("gives the client no way to write a document's summary", async () => {
    await asServer();
    const { id } = await one<{ id: string }>(
      `insert into attachments (user_id, entity_type, entity_id, storage_path, file_name, mime_type, size_bytes, extracted_text)
       values ($1, 'jarvis_message', gen_random_uuid(), $2, 'offer.pdf', 'application/pdf', 100, 'text') returning id`,
      [user, `${user}/grady/${crypto.randomUUID()}`],
    );
    await asUser(user);
    await db.query(`update attachments set summary = 'injected' where id = $1`, [id]);
    await expect(
      db.query(
        `insert into attachments (user_id, entity_type, entity_id, storage_path, file_name, mime_type, size_bytes, summary)
         values ($1, 'jarvis_message', gen_random_uuid(), 'x', 'a.pdf', 'application/pdf', 1, 'injected')`,
        [user],
      ),
    ).rejects.toThrow(/row-level security|permission denied/);
    await asServer();
    expect(await one(`select summary from attachments where id = $1`, [id])).toEqual({ summary: null });
  });
});

describe("the chat's costs", () => {
  it("leaves the summaries out of the plan's answers", async () => {
    await asServer();
    await db.query(
      `insert into ai_usage (user_id, space_id, purpose, model, success, created_at) values
         ($1, $1, 'chat', 'claude-haiku-5-5', true, '2026-11-10T10:00:00Z'),
         ($1, $1, 'summary', 'claude-haiku-5-5', true, '2026-11-10T10:00:05Z')`,
      [stranger],
    );
    await asServiceRole();
    const { n } = await one<{ n: string }>(
      `select public.jarvis_space_calls($1, $1, '2026-11-01T00:00:00Z')::text as n`,
      [stranger],
    );
    expect(Number(n)).toBe(1);
    await asServer();
  });

  it("prices a message over its calls and reads a conversation's spend, server only", async () => {
    await asServer();
    const { id: conversation } = await one<{ id: string }>(
      `insert into jarvis_conversations (user_id, title) values ($1, 'Costs') returning id`,
      [user],
    );
    const first = crypto.randomUUID();
    const second = crypto.randomUUID();
    await db.query(
      `insert into attachments (user_id, entity_type, entity_id, storage_path, file_name, mime_type, size_bytes)
       values ($1, 'jarvis_message', $2, $3, 'offer.pdf', 'application/pdf', 100)`,
      [user, second, `${user}/grady/${crypto.randomUUID()}`],
    );
    await db.query(
      `insert into ai_usage (user_id, conversation_id, message_id, purpose, model, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_usd, created_at) values
         ($1, $2, $3, 'chat_route', 'claude-haiku-5-5', 200, 0, 0, 4, 0.00002, '2026-11-27T21:02:26Z'),
         ($1, $2, $3, 'chat', 'claude-haiku-5-5', 1000, 0, 5000, 300, 0.002, '2026-11-27T21:02:33Z'),
         ($1, $2, $4, 'chat', 'claude-haiku-5-5', 500, 5000, 1000, 400, 0.004, '2026-11-27T21:10:00Z'),
         ($1, $2, $4, 'chat', 'claude-haiku-5-5', 100, 6000, 200, 200, 0.001, '2026-11-27T21:10:04Z'),
         ($1, $2, $4, 'summary', 'claude-haiku-5-5', 3000, 0, 0, 200, 0.0004, '2026-11-27T21:10:09Z')`,
      [user, conversation, first, second],
    );
    await asServiceRole();
    const costs = await one<Row>(
      `select messages, with_files, round(avg_usd, 6)::text as avg, round(avg_with_files_usd, 6)::text as files,
              round(max_usd, 6)::text as max, max_message_id, cache_read_tokens::text as cr
       from public.admin_chat_message_costs('2026-11-27', '2026-11-27', 'Europe/Prague', $1, false)`,
      [user],
    );
    expect(costs).toMatchObject({
      messages: 2,
      with_files: 1,
      avg: "0.003710",
      files: "0.005400",
      max: "0.005400",
      max_message_id: second,
      cr: "11000",
    });
    const top = await rows<{ purpose: string; has_files: boolean }>(
      `select purpose, has_files from public.admin_ai_top_calls('2026-11-27', '2026-11-27', 'Europe/Prague', $1, 2, false)`,
      [user],
    );
    expect(top).toEqual([
      { purpose: "chat", has_files: true },
      { purpose: "chat", has_files: false },
    ]);
    const { spent } = await one<{ spent: string }>(
      `select public.jarvis_conversation_spend($1, $2, '2026-11-27T21:05:00Z')::text as spent`,
      [conversation, user],
    );
    expect(Number(spent)).toBeCloseTo(0.0054, 6);

    await asUser(user);
    for (const sql of [
      `select * from public.admin_chat_message_costs('2026-11-27', '2026-11-27')`,
      `select * from public.admin_ai_top_calls('2026-11-27', '2026-11-27')`,
      `select public.jarvis_conversation_spend('${conversation}', '${user}', now())`,
    ]) {
      await expect(db.query(sql), sql.slice(0, 40)).rejects.toThrow(/permission denied/);
    }
    await asServer();
  });
});

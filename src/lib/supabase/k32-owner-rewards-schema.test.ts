// @vitest-environment node
//
// Step 32.3 on the real migrations (PGlite):
//   * the owner's reward: no plan = nothing changes; with a plan the owner
//     earns from a won deal like a worker, a manual reward and a payout
//     booked as the owner's draw; nobody but the owner manages it, the
//     foreign keys still hold a worker's rows and take them with the worker,
//   * the private channel of typing: members hear, only members who show
//     their status send,
//   * feedback_status(): the facts of a new account and the checks of the
//     thresholds,
//   * the FAQ of the guide: a thumb once per token, counted on its entry.

import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newDefinition, type RuleDefinition } from "@/features/workers/rewards/definition";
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

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function as<T>(uid: string, run: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try {
    return await run();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
async function asService<T>(run: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '', false); set role service_role;`);
  try {
    return await run();
  } finally {
    await db.exec(`reset role;`);
  }
}
async function createAuthUser() {
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, '{"locale":"cs"}') returning id`,
    [`${crypto.randomUUID()}@example.com`],
  );
  return id;
}
async function hire(account: string, actions: Record<string, string[]> = {}) {
  const { id } = await one<{ id: string }>(
    `insert into workers (owner_id, user_id, name, status) values ($1, $2, 'W', 'active') returning id`,
    [owner, account],
  );
  await as(owner, () =>
    db.query(
      `insert into worker_permission_grants (owner_id, worker_id, section, action, allowed)
       select $1, $2, c.section, c.action, coalesce((($3::jsonb) -> c.section) ? c.action, false)
       from permission_catalog() c
       on conflict (worker_id, section, action) do update set allowed = excluded.allowed`,
      [owner, id, JSON.stringify(actions)],
    ),
  );
  return id;
}
/** A plan of the person (a worker id, or the owner's id for the owner), written by the owner. */
async function plan(person: string, definitions: RuleDefinition[]) {
  return as(owner, async () => {
    const { id } = await one<{ id: string }>(
      `insert into reward_plans (space_id, worker_id, approval, currency) values ($1, $2, 'auto', 'CZK') returning id`,
      [owner, person],
    );
    for (const [index, definition] of definitions.entries()) {
      await db.query(
        `insert into reward_plan_rules (plan_id, space_id, worker_id, kind, definition, position)
         values ($1, $2, $3, 'event', $4, $5)`,
        [id, owner, person, JSON.stringify(definition), index],
      );
    }
    return id;
  });
}
async function stage(key: string) {
  return (
    await one<{ id: string }>(`select id from pipeline_stages where user_id = $1 and system_key = $2`, [owner, key])
  ).id;
}
async function earned(person: string) {
  return (
    await rows<{ amount: string }>(
      `select amount::text from reward_entries where worker_id = $1 and corrects_id is null and reversed_at is null
       order by created_at, id`,
      [person],
    )
  ).map((row) => row.amount);
}
const percentOfDeal = (percent: number): RuleDefinition => ({
  ...newDefinition("deal.won"),
  reward: { type: "percent", percent },
});

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  owner = await createAuthUser();
}, 240_000);

afterAll(async () => {
  await db?.close();
});

describe("the owner's reward", () => {
  it("changes nothing while the owner has no plan", async () => {
    const lead = await stage("lead");
    const won = await stage("won");
    const deal = await as(owner, async () =>
      (
        await one<{ id: string }>(
          `insert into deals (user_id, stage_id, title, value, currency) values ($1, $2, 'Bez plánu', 10000, 'CZK') returning id`,
          [owner, lead],
        )
      ).id,
    );
    await as(owner, () => db.query(`update deals set stage_id = $1 where id = $2`, [won, deal]));
    expect(await earned(owner)).toEqual([]);
    expect(await one<{ id: string | null }>(`select reward_worker_of($1, $1) as id`, [owner])).toEqual({ id: null });
  });

  it("pays the owner and the worker their share of a won deal", async () => {
    const account = await createAuthUser();
    const worker = await hire(account, { pipeline: ["view", "create", "update", "change_stage"] });
    await plan(worker, [percentOfDeal(10)]);
    await plan(owner, [percentOfDeal(20)]);
    const lead = await stage("lead");
    const won = await stage("won");
    const deal = await as(owner, async () =>
      (
        await one<{ id: string }>(
          `insert into deals (user_id, stage_id, title, value, currency) values ($1, $2, 'Velký', 50000, 'CZK') returning id`,
          [owner, lead],
        )
      ).id,
    );
    await as(owner, () => db.query(`select deal_set_assignees($1, $2)`, [deal, [owner, account]]));
    await as(owner, () => db.query(`update deals set stage_id = $1 where id = $2`, [won, deal]));
    expect(await earned(owner)).toEqual(["10000.00"]);
    expect(await earned(worker)).toEqual(["5000.00"]);
    // The owner reads both; the worker only their own.
    const seenByOwner = await as(owner, () =>
      rows<{ worker_id: string }>(`select worker_id from reward_entries where source_id = $1`, [deal]),
    );
    expect(seenByOwner.map((row) => row.worker_id).sort()).toEqual([owner, worker].sort());
    const seenByWorker = await as(account, () =>
      rows<{ worker_id: string }>(`select worker_id from reward_entries where source_id = $1`, [deal]),
    );
    expect(seenByWorker.map((row) => row.worker_id)).toEqual([worker]);
  });

  it("books a payout to the owner as the owner's draw", async () => {
    await as(owner, () =>
      db.query(`select reward_add_manual($1, 1500, 'CZK', null, 'Bonus za kvartál')`, [owner]),
    );
    const entries = await rows<{ id: string }>(
      `select id from reward_entries where worker_id = $1 and status = 'approved'`,
      [owner],
    );
    const payout = await as(owner, async () =>
      (
        await one<{ id: string }>(`select reward_payout_create($1, $2, null, null, 'Výběr majitele') as id`, [
          owner,
          entries.map((entry) => entry.id),
        ])
      ).id,
    );
    const booked = await one<{ category: string; amount: string }>(
      `select t.category, t.amount::text from reward_payouts p join transactions t on t.id = p.transaction_id where p.id = $1`,
      [payout],
    );
    expect(booked).toEqual({ category: "ownerDraw", amount: "11500.00" });
  });

  it("lets nobody but the owner manage the owner's rewards", async () => {
    const account = await createAuthUser();
    const manager = await hire(account, { company: ["view", "view_all", "rewards"] });
    expect(
      await as(account, () => one<{ ok: boolean }>(`select reward_can_manage($1, $1) as ok`, [owner])),
    ).toEqual({ ok: false });
    expect(
      await as(owner, () => one<{ ok: boolean }>(`select reward_can_manage($1, $1) as ok`, [owner])),
    ).toEqual({ ok: true });
    // The manager does not see the owner's plan and cannot pay the owner a reward.
    expect(
      await as(account, () => rows(`select id from reward_plans where worker_id = $1`, [owner])),
    ).toEqual([]);
    await expect(
      as(account, () => db.query(`select reward_add_manual($1, 100, 'CZK', null, 'Sám sobě')`, [owner])),
    ).rejects.toThrow(/reward_forbidden/);
    // Nor makes a plan in their own name in the owner's space.
    await expect(
      as(account, () =>
        db.query(`insert into reward_plans (space_id, worker_id, currency) values ($1, $2, 'CZK')`, [owner, account]),
      ),
    ).rejects.toThrow();
    expect(manager).toBeTruthy();
  });

  it("keeps the foreign key of a worker's rows and their cascade", async () => {
    // Row level security refuses it first; without it, the foreign key does.
    await expect(
      as(owner, () =>
        db.query(`insert into reward_plans (space_id, worker_id, currency) values ($1, gen_random_uuid(), 'CZK')`, [owner]),
      ),
    ).rejects.toThrow();
    await expect(
      db.query(`insert into reward_plans (space_id, worker_id, currency) values ($1, gen_random_uuid(), 'CZK')`, [owner]),
    ).rejects.toThrow(/reward_plans_worker_fkey/);
    const account = await createAuthUser();
    const worker = await hire(account);
    await plan(worker, []);
    await as(owner, () => db.query(`select reward_add_manual($1, 200, 'CZK', null, 'Díky')`, [worker]));
    expect(await earned(worker)).toEqual(["200.00"]);
    await db.query(`delete from workers where id = $1`, [worker]);
    expect(await earned(worker)).toEqual([]);
    expect(await rows(`select id from reward_plans where worker_id = $1`, [worker])).toEqual([]);
  });
});

describe("typing in Messages", () => {
  it("is heard by members and sent only by those who show their status", async () => {
    const account = await createAuthUser();
    const worker = await hire(account);
    const stranger = await createAuthUser();
    const { id: group } = await as(owner, () =>
      one<{ id: string }>(`insert into worker_groups (name) values ('Prodej') returning id`),
    );
    await as(owner, () =>
      db.query(`insert into worker_group_members (group_id, worker_id) values ($1, $2)`, [group, worker]),
    );
    const { id: channel } = await one<{ id: string }>(`select id from chat_channels where group_id = $1`, [group]);
    const allowed = (uid: string, topic: string, send: boolean) =>
      as(uid, async () =>
        (await one<{ ok: boolean }>(`select chat_typing_topic_allowed($1, $2) as ok`, [topic, send])).ok,
      );
    const topic = `chat-typing:${channel}`;
    expect(await allowed(owner, topic, true)).toBe(true);
    expect(await allowed(account, topic, false)).toBe(true);
    expect(await allowed(account, topic, true)).toBe(true);
    expect(await allowed(stranger, topic, false)).toBe(false);
    expect(await allowed(owner, `chat-typing:not-a-uuid`, false)).toBe(false);
    await as(account, () =>
      db.query(
        `insert into user_settings (user_id, show_online) values ($1, false)
         on conflict (user_id) do update set show_online = false`,
        [account],
      ),
    );
    expect(await allowed(account, topic, true)).toBe(false);
    expect(await allowed(account, topic, false)).toBe(true);
  });
});

describe("feedback only from settled accounts", () => {
  it("reports a new account as new", async () => {
    const fresh = await createAuthUser();
    const status = await as(fresh, async () =>
      (await one<{ status: Record<string, unknown> }>(`select feedback_status() as status`)).status,
    );
    expect(status).toMatchObject({ active_days: 0, records: 0, last_satisfaction_at: null, feedback_last_at: null });
    expect(status.rules).toEqual({
      min_account_days: 30,
      min_active_days: 10,
      min_records: 5,
      interval_days: 60,
      settle_seconds: 120,
    });
  });

  it("checks the thresholds", async () => {
    const ok = async (value: unknown) =>
      (await one<{ ok: boolean }>(`select valid_feedback_rules($1::jsonb) as ok`, [JSON.stringify(value)])).ok;
    const good = { min_account_days: 30, min_active_days: 10, min_records: 5, interval_days: 60, settle_seconds: 120 };
    expect(await ok(good)).toBe(true);
    expect(await ok({ ...good, min_active_days: 31 })).toBe(false);
    expect(await ok({ ...good, interval_days: 0 })).toBe(false);
    expect(await ok({ ...good, settle_seconds: 1.5 })).toBe(false);
    expect(await ok({ ...good, extra: 1 })).toBe(false);
    await expect(
      db.query(`insert into app_settings (key, value) values ('feedback_rules', '{"min_records": 3}')`),
    ).rejects.toThrow(/app_settings_feedback_rules_valid/);
  });
});

describe("the FAQ of the guide", () => {
  it("takes one thumb per token and counts it on the entry", async () => {
    const { id: faq } = await asService(() =>
      one<{ id: string }>(
        `insert into guide_faq (section, locale, question, question_norm, answer)
         values ('pipeline', 'cs', 'Jak přidám obchod?', 'jak pridam obchod', '{"kind":"steps","answer":"Klikni na Nový obchod."}')
         returning id`,
      ),
    );
    const token = crypto.randomUUID();
    await asService(() =>
      db.query(
        `insert into guide_questions (section, role, locale, question, question_norm, outcome, faq_id, rate_token)
         values ('pipeline', 'owner', 'cs', 'Jak přidám obchod?', 'jak pridam obchod', 'steps', $1, $2)`,
        [faq, token],
      ),
    );
    await asService(() => db.query(`select guide_faq_asked($1, true, false)`, [faq]));
    const rate = (value: number) =>
      asService(async () => (await one<{ ok: boolean }>(`select guide_question_rate($1, $2::smallint) as ok`, [token, value])).ok);
    expect(await rate(1)).toBe(true);
    expect(await rate(-1)).toBe(false);
    expect(
      await one(`select asked, cached, helpful, unhelpful, internal_only from guide_faq where id = $1`, [faq]),
    ).toEqual({ asked: 1, cached: 1, helpful: 1, unhelpful: 0, internal_only: false });
    // Nobody signed in reads or writes it.
    await expect(as(owner, () => db.query(`select id from guide_faq`))).rejects.toThrow();
  });
});

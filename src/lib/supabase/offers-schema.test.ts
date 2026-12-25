// @vitest-environment node
//
// Offers (36.4) on the real migrations (PGlite).

import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGLITE_EXTENSIONS } from "./pglite-extensions";
import { computeOfferTotals } from "@/features/offers/totals";
import type { OfferLine } from "@/features/offers/types";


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
let viewer: string; // pipeline: view only
let editor: string; // pipeline: view + update (no invoices)
let sender: string; // pipeline: view + update, invoices: view + issue
let stranger: string;
let dealId: string;
let otherDeal: string;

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


// Offers (36.4) on the real migrations (PGlite): the totals of the database
// are those of computeOfferTotals, who reads and writes an offer by the
// deal's own rules, what the client may never write, the number, sending,
// versions and the client's answer through the server only.

function lineRand(seed: { n: number }) {
  // A small deterministic generator, so a failure repeats.
  seed.n = (seed.n * 1103515245 + 12345) % 2147483648;
  return seed.n / 2147483648;
}

function randomItems(seed: { n: number }): OfferLine[] {
  const count = 1 + Math.floor(lineRand(seed) * 6);
  const rates = [21, 12, 0, 15, 10.5];
  const out: OfferLine[] = [];
  for (let i = 0; i < count; i += 1) {
    if (lineRand(seed) < 0.15) {
      out.push({ id: `g${i}`, kind: "group", name: "G" });
      continue;
    }
    const discountRoll = lineRand(seed);
    out.push({
      id: `i${i}`,
      kind: "item",
      name: "X",
      description: null,
      quantity: Math.round(lineRand(seed) * 50000) / 1000,
      unit: "ks",
      unit_price: Math.round(lineRand(seed) * 1000000) / 100,
      vat_rate: rates[Math.floor(lineRand(seed) * rates.length)]!,
      discount:
        discountRoll < 0.3
          ? { type: "percent", value: Math.round(lineRand(seed) * 10000) / 100 }
          : discountRoll < 0.5
            ? { type: "amount", value: Math.round(lineRand(seed) * 50000) / 100 }
            : null,
      optional: lineRand(seed) < 0.2,
      selected: lineRand(seed) < 0.5,
      source: null,
    });
  }
  return out;
}

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await createAuthUser();
  owner = await createAuthUser();
  viewer = await createAuthUser();
  editor = await createAuthUser();
  sender = await createAuthUser();
  stranger = await createAuthUser();
  await hire(owner, viewer, [
    ["pipeline", "view"],
    ["pipeline", "view_all"],
  ]);
  await hire(owner, editor, [
    ["pipeline", "view"],
    ["pipeline", "view_all"],
    ["pipeline", "update"],
  ]);
  await hire(owner, sender, [
    ["pipeline", "view"],
    ["pipeline", "view_all"],
    ["pipeline", "update"],
    ["invoices", "view"],
    ["invoices", "issue"],
  ]);
  await db.query(
    `insert into invoice_profiles (user_id, name, vat_payer, vat_no, country, email)
     values ($1, 'Okna Novák s.r.o.', true, 'CZ12345678', 'CZ', 'info@example.com')`,
    [owner],
  );
  const stage = async (space: string) =>
    (
      await one<{ id: string }>(
        `select id from pipeline_stages where user_id = $1 and not is_won and not is_lost order by position limit 1`,
        [space],
      )
    ).id;
  dealId = (
    await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title, created_by) values ($1, $2, 'Okna do kavárny', $1) returning id`,
      [owner, await stage(owner)],
    )
  ).id;
  otherDeal = (
    await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title, created_by) values ($1, $2, 'Cizí', $1) returning id`,
      [stranger, await stage(stranger)],
    )
  ).id;
}, 120_000);

afterAll(async () => {
  await db.close();
});

describe("totals", () => {
  it("the database counts exactly like computeOfferTotals", async () => {
    const seed = { n: 7 };
    for (let run = 0; run < 150; run += 1) {
      const items = randomItems(seed);
      const vat = run % 2 === 0 ? "vat" : "none";
      const roll = lineRand(seed);
      const kind = roll < 0.35 ? "percent" : roll < 0.7 ? "amount" : null;
      const value = kind === "percent" ? Math.round(lineRand(seed) * 10000) / 100 : Math.round(lineRand(seed) * 200000) / 100;
      const { totals } = await one<{ totals: Record<string, unknown> }>(
        `select offer_totals($1::jsonb, $2, $3, $4) as totals`,
        [JSON.stringify(items), vat, kind, kind ? value : null],
      );
      const ts = computeOfferTotals(items, vat, kind, kind ? value : null);
      const label = JSON.stringify({ items, vat, kind, value });
      expect(Number(totals.items_total), label).toBe(ts.itemsTotal);
      expect(Number(totals.discount), label).toBe(ts.discount);
      expect(Number(totals.subtotal), label).toBe(ts.subtotal);
      expect(Number(totals.vat_total), label).toBe(ts.vatTotal);
      expect(Number(totals.total), label).toBe(ts.total);
    }
  });
});

describe("an offer of a deal", () => {
  let offerId: string;

  it("the owner makes a draft; status, number and totals are the database's", async () => {
    const items: OfferLine[] = [
      { id: "a", kind: "item", name: "Okno", description: null, quantity: 2, unit: "ks", unit_price: 1000, vat_rate: 21, discount: { type: "percent", value: 10 }, optional: false, selected: false, source: null },
      { id: "b", kind: "item", name: "Montáž", description: null, quantity: 1, unit: "ks", unit_price: 500, vat_rate: 21, discount: null, optional: true, selected: true, source: null },
    ];
    const row = await as(
      owner,
      () =>
        one<Row>(
          `insert into offers (user_id, deal_id, title, items) values ($1, $2, 'Okna', $3::jsonb)
           returning id, status, number, version, root_id, subtotal, total, vat_mode, snapshot, valid_until, created_by`,
          [owner, dealId, JSON.stringify(items)],
        ),
      owner,
    );
    offerId = row.id as string;
    expect(row).toMatchObject({ status: "draft", number: null, version: 1, root_id: offerId, vat_mode: "vat", created_by: owner });
    // 1800 + 500 (the ticked optional one) = 2300 without VAT.
    expect(Number(row.subtotal)).toBe(2300);
    expect(Number(row.total)).toBe(2783);
    expect((row.snapshot as { supplier: { name: string } }).supplier.name).toBe("Okna Novák s.r.o.");
    expect(row.valid_until).not.toBeNull();
  });

  it("the client can not set a status, a number, a total or the link's hash", async () => {
    await as(
      owner,
      async () => {
        const forced = await one<Row>(
          `insert into offers (user_id, deal_id, title) values ($1, $2, 'x') returning status, number, total`,
          [owner, dealId],
        );
        expect(forced).toMatchObject({ status: "draft", number: null });
        await expect(
          db.query(`update offers set status = 'accepted' where id = $1`, [offerId]),
        ).rejects.toThrow();
        await expect(
          db.query(`update offers set public_token_hash = repeat('a', 64) where id = $1`, [offerId]),
        ).rejects.toThrow();
        await expect(db.query(`select public_token_hash from offers where id = $1`, [offerId])).rejects.toThrow();
        await db.query(`update offers set total = 1 where id = $1`, [offerId]).catch(() => undefined);
        await expect(db.query(`select offer_assign_number($1)`, [offerId])).resolves.toBeDefined();
      },
      owner,
    );
    const { total, number } = await one<{ total: string; number: string }>(
      `select total, number from offers where id = $1`,
      [offerId],
    );
    expect(Number(total)).toBe(2783);
    expect(number).toMatch(/^N-\d{4}-0001$/);
  });

  it("follows the deal's rules: view reads, update writes, strangers get nothing", async () => {
    await as(
      viewer,
      async () => {
        expect((await rows(`select id from offers where id = $1`, [offerId])).length).toBe(1);
        await expect(
          db.query(`insert into offers (user_id, deal_id) values ($1, $2)`, [owner, dealId]),
        ).rejects.toThrow();
        expect((await db.query(`update offers set title = 'y' where id = $1`, [offerId])).affectedRows).toBe(0);
      },
      owner,
    );
    await as(
      editor,
      async () => {
        const made = await one<Row>(
          `insert into offers (user_id, deal_id, title) values ($1, $2, 'Od kolegy') returning id, created_by`,
          [owner, dealId],
        );
        expect(made.created_by).toBe(editor);
        // Sending is the right of invoices.
        await expect(db.query(`select offer_assign_number($1)`, [made.id])).rejects.toThrow(/section_access_denied/);
      },
      owner,
    );
    await as(stranger, async () => {
      expect((await rows(`select id from offers where deal_id = $1`, [dealId])).length).toBe(0);
      await expect(
        db.query(`insert into offers (user_id, deal_id) values ($1, $2)`, [owner, dealId]),
      ).rejects.toThrow();
      expect((await db.query(`delete from offers where deal_id = $1`, [dealId])).affectedRows).toBe(0);
    });
    // A deal of another space never carries the owner's offer.
    await expect(
      as(owner, () => db.query(`insert into offers (user_id, deal_id) values ($1, $2)`, [owner, otherDeal]), owner),
    ).rejects.toThrow();
  });

  it("sent: frozen for the client, a new version keeps the number, sending it supersedes the old one", async () => {
    const hash = "a".repeat(64);
    const sent = await as(sender, () => one<Row>(`select * from offer_mark_sent($1, $2)`, [offerId, hash]), owner);
    expect(sent).toMatchObject({ status: "sent", public_token_hash: hash });
    await as(
      owner,
      async () => {
        await expect(db.query(`update offers set title = 'změna' where id = $1`, [offerId])).rejects.toThrow(
          /offer_sent/,
        );
        expect((await db.query(`delete from offers where id = $1`, [offerId])).affectedRows).toBe(0);
        const v2 = await one<Row>(`select * from offer_new_version($1)`, [offerId]);
        expect(v2).toMatchObject({ status: "draft", version: 2, root_id: offerId, number: sent.number });
        // Asked again: the same draft, not a third version.
        const again = await one<Row>(`select * from offer_new_version($1)`, [offerId]);
        expect(again.id).toBe(v2.id);
        await db.query(`select offer_mark_sent($1, $2)`, [v2.id, "b".repeat(64)]);
      },
      owner,
    );
    const old = await one<Row>(`select superseded_by from offers where id = $1`, [offerId]);
    expect(old.superseded_by).not.toBeNull();
    // The client of the old link can not accept it any more.
    await expect(
      db.query(`select offer_public_decide($1, true, '{}', '', '')`, [hash]),
    ).rejects.toThrow(/offer_superseded/);
  });

  it("the client's page: the first view and the answer tell the salesperson, once", async () => {
    const hash = "b".repeat(64);
    const { id: v2 } = await one<{ id: string }>(`select id from offers where public_token_hash = $1`, [hash]);
    expect((await one<{ s: string }>(`select offer_public_view($1) as s`, [hash])).s).toBe("viewed");
    expect((await one<{ s: string }>(`select offer_public_view($1) as s`, [hash])).s).toBe("viewed");
    const decided = await one<Row>(
      `select * from offer_public_decide($1, true, array['b'], ' Jana ', 'Platí')`,
      [hash],
    );
    expect(decided).toMatchObject({ status: "accepted", decision_name: "Jana", decision_message: "Platí" });
    await expect(
      db.query(`select offer_public_decide($1, false, '{}', '', '')`, [hash]),
    ).rejects.toThrow(/offer_decided/);
    const notes = await rows<{ kind: string; user_id: string; offer_id: string }>(
      `select kind, user_id, offer_id from account_notifications where offer_id = $1 order by created_at`,
      [v2],
    );
    expect(notes.map((note) => note.kind).sort()).toEqual(["offer_accepted", "offer_viewed"]);
    expect(new Set(notes.map((note) => note.user_id))).toEqual(new Set([owner]));
    // Nobody signed in calls the page's functions.
    await expect(
      as(owner, () => db.query(`select offer_public_view($1)`, [hash]), owner),
    ).rejects.toThrow();
  });

  it("an expired offer can not be accepted", async () => {
    const { id } = await as(
      owner,
      () => one<{ id: string }>(`insert into offers (user_id, deal_id, title) values ($1, $2, 'Stará') returning id`, [owner, dealId]),
      owner,
    );
    await as(owner, () => db.query(`select offer_assign_number($1)`, [id]), owner);
    await as(owner, () => db.query(`select offer_mark_sent($1, $2)`, [id, "c".repeat(64)]), owner);
    await db.query(`update offers set valid_until = current_date - 3 where id = $1`, [id]);
    await expect(
      db.query(`select offer_public_decide($1, true, '{}', '', '')`, ["c".repeat(64)]),
    ).rejects.toThrow(/offer_expired/);
  });

  it("numbers have no gaps: a numbered first draft stays, numbers never repeat", async () => {
    const make = (title: string) =>
      as(
        owner,
        () => one<{ id: string }>(`insert into offers (user_id, deal_id, title) values ($1, $2, $3) returning id`, [owner, dealId, title]),
        owner,
      );
    const plain = await make("Bez čísla");
    const numbered = await make("S číslem");
    const [first, second] = await Promise.all([
      as(owner, () => one<{ n: string }>(`select offer_assign_number($1) as n`, [numbered.id]), owner),
      as(owner, () => one<{ n: string }>(`select offer_assign_number($1) as n`, [numbered.id]), owner),
    ]);
    // Asked twice, the offer keeps one number.
    expect(first.n).toBe(second.n);
    await as(
      owner,
      async () => {
        // A draft whose e-mail never left keeps its number; an unnumbered draft goes.
        await expect(db.query(`delete from offers where id = $1`, [numbered.id])).rejects.toThrow(/offer_numbered/);
        expect((await db.query(`delete from offers where id = $1`, [plain.id])).affectedRows).toBe(1);
      },
      owner,
    );
    const { duplicates } = await one<{ duplicates: number }>(
      `select count(*)::int as duplicates from (
         select number from offers where user_id = $1 and number is not null and id = root_id
         group by number having count(*) > 1) d`,
      [owner],
    );
    expect(duplicates).toBe(0);
    await expect(
      db.query(`update offers set number = $2 where id = (select id from offers where user_id = $1 and number is null and id = root_id limit 1)`, [owner, first.n]),
    ).rejects.toThrow();
  });

  it("deleting a whole deal still takes its numbered offers along", async () => {
    const stageId = (
      await one<{ id: string }>(
        `select id from pipeline_stages where user_id = $1 and not is_won and not is_lost order by position limit 1`,
        [owner],
      )
    ).id;
    const deal = await one<{ id: string }>(
      `insert into deals (user_id, stage_id, title, created_by) values ($1, $2, 'Smazat celé', $1) returning id`,
      [owner, stageId],
    );
    const offer = await as(
      owner,
      () => one<{ id: string }>(`insert into offers (user_id, deal_id, title) values ($1, $2, 'S číslem') returning id`, [owner, deal.id]),
      owner,
    );
    await as(owner, () => db.query(`select offer_assign_number($1)`, [offer.id]), owner);
    // The app deletes a deal with the user's client: the cascade is not stopped.
    await as(owner, () => db.query(`delete from deals where id = $1`, [deal.id]), owner);
    expect(await rows(`select id from offers where id = $1`, [offer.id])).toEqual([]);
  });

  it("the visitor's limit counts every attempt in the hour", async () => {
    const client = "f".repeat(32);
    for (let i = 0; i < 3; i += 1) await db.query(`select offer_rate_take($1, 'decide', 3)`, [client]);
    await expect(db.query(`select offer_rate_take($1, 'decide', 3)`, [client])).rejects.toThrow(/rate_limited/);
  });

  it("the card's badge is the latest offer of each deal", async () => {
    const badges = await as(owner, () => rows<Row>(`select * from offer_badges($1)`, [owner]), owner);
    expect(badges).toHaveLength(1);
    expect(badges[0]!.deal_id).toBe(dealId);
  });

  it("only the owner writes the look of the offers; who makes offers reads it", async () => {
    await as(
      owner,
      () =>
        db.query(
          `insert into offer_profiles (user_id, intro_text, number_prefix, accent_color) values ($1, '  Dobrý den ', 'NAB-', '#0b7285')`,
          [owner],
        ),
      owner,
    );
    const saved = await one<Row>(`select intro_text, accent_color from offer_profiles where user_id = $1`, [owner]);
    expect(saved).toEqual({ intro_text: "Dobrý den", accent_color: "#0B7285" });
    await as(
      editor,
      async () => {
        expect((await rows(`select 1 from offer_profiles where user_id = $1`, [owner])).length).toBe(1);
        expect((await db.query(`update offer_profiles set intro_text = 'x' where user_id = $1`, [owner])).affectedRows).toBe(0);
      },
      owner,
    );
    await as(stranger, async () => {
      expect((await rows(`select 1 from offer_profiles where user_id = $1`, [owner])).length).toBe(0);
      // The guard's helper gives a stranger nothing of the company.
      expect((await one<{ s: unknown }>(`select offer_snapshot($1) as s`, [owner])).s).toBeNull();
    });
  });
});

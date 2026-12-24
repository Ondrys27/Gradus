// @vitest-environment node
//
// One account, several companies (step 22.4): memberships, the active space
// from the x-gradus-space header and row level security by membership. The
// core of it is the isolation sweep: for EVERY table with row level security
// and an owner column, a row of a space the account does not belong to is
// invisible to it and it can not insert, change or delete one, even with the
// header naming that space. Runs every migration in PGlite with the same
// Supabase stubs as schema.test.ts (shared helpers in pglite-harness.ts).

import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applyMigrations,
  dropCheckConstraints,
  migrationFiles,
  ONE_PER_ACCOUNT,
  openStubbedDb,
  pgSession,
  sweepTargets as sweepTargetsOf,
  type Row,
  type Target,
} from "./pglite-harness";

let db: PGlite;

const session = pgSession(() => db);
const { rows, one, asUser, asServer, createAuthUser, hire } = session;

async function workspace() {
  return (await one<{ ws: string }>(`select current_workspace_id() as ws`)).ws;
}

let ownerX: string;
let ownerY: string;
let ownerZ: string;
let member: string;
let workerOfY: string;
let memberInX: string;
let memberInY: string;
/** Never worked anywhere; not the first account either (that one owns the application). */
let stranger: string;

beforeAll(async () => {
  db = await openStubbedDb();
  await applyMigrations(db, migrationFiles());
  ownerX = await createAuthUser();
  ownerY = await createAuthUser();
  ownerZ = await createAuthUser();
  member = await createAuthUser();
  workerOfY = await createAuthUser();
  stranger = await createAuthUser();
  // The member works for X with every right, used to work for Y (removed now)
  // and works for Z with only "pipeline: view".
  memberInX = await hire(ownerX, member, "all");
  memberInY = await hire(ownerY, member, "all", "inactive");
  await hire(ownerZ, member, [["pipeline", "view"]]);
  await hire(ownerY, workerOfY, "all");
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("memberships", () => {
  it("every account owns its space, every worker record is a membership", async () => {
    await asServer();
    const mine = await rows<{
      space_id: string;
      role: string;
      status: string;
      worker_id: string | null;
    }>(
      `select space_id, role, status, worker_id from memberships where user_id = $1 order by role, space_id`,
      [member],
    );
    expect(mine.find((m) => m.role === "owner")).toMatchObject({
      space_id: member,
      status: "active",
    });
    expect(mine.find((m) => m.space_id === ownerX)).toMatchObject({
      role: "worker",
      status: "active",
      worker_id: memberInX,
    });
    expect(mine.find((m) => m.space_id === ownerY)).toMatchObject({
      role: "worker",
      status: "removed",
      worker_id: memberInY,
    });
  });

  it("follows the worker record: deactivated = removed, back again = active", async () => {
    const account = await createAuthUser();
    const id = await hire(ownerX, account, [["contacts", "view"]]);
    const status = async () =>
      await one<{ status: string; left_at: string | null }>(
        `select status, left_at from memberships where user_id = $1 and space_id = $2`,
        [account, ownerX],
      );
    expect((await status()).status).toBe("active");
    await db.query(`update workers set status = 'inactive' where id = $1`, [id]);
    expect(await status()).toMatchObject({ status: "removed" });
    expect((await status()).left_at).not.toBeNull();
    await db.query(`update workers set status = 'active' where id = $1`, [id]);
    expect(await status()).toMatchObject({ status: "active", left_at: null });
    await db.query(`update workers set user_id = null where id = $1`, [id]);
    expect((await status()).status).toBe("removed");
  });

  it("an account may work for several companies", async () => {
    await asServer();
    const { n } = await one<{ n: number }>(
      `select count(*)::int as n from workers where user_id = $1 and status = 'active'`,
      [member],
    );
    expect(n).toBe(2);
  });

  it("the client reads its own memberships and writes none", async () => {
    await asUser(member);
    const seen = await rows<{ space_id: string }>(`select space_id from memberships`);
    expect(new Set(seen.map((m) => m.space_id))).toEqual(new Set([member, ownerX, ownerY, ownerZ]));
    await expect(
      db.query(
        `insert into memberships (user_id, space_id, role, worker_id, status) values ($1, $2, 'worker', $3, 'active')`,
        [member, ownerY, memberInY],
      ),
    ).rejects.toThrow();
    const updated = await db
      .query(`update memberships set status = 'active' where space_id = $1`, [ownerY])
      .catch(() => ({ affectedRows: 0 }));
    expect(updated.affectedRows ?? 0).toBe(0);
    // The owner sees who belongs to their space; nobody else's.
    await asUser(ownerY);
    const ofY = await rows<{ user_id: string }>(
      `select user_id from memberships where space_id = $1`,
      [ownerY],
    );
    expect(new Set(ofY.map((m) => m.user_id))).toEqual(new Set([ownerY, member, workerOfY]));
    expect((await rows(`select 1 from memberships where space_id = $1`, [ownerX])).length).toBe(0);
    await asServer();
  });
});

describe("the active space", () => {
  it("is the space asked for when the account belongs there, else the default", async () => {
    await asUser(member);
    expect(await workspace()).toBe(ownerX); // the first company, as before 22.4
    await asUser(member, member);
    expect(await workspace()).toBe(member);
    await asUser(member, ownerZ);
    expect(await workspace()).toBe(ownerZ);
    await asUser(member, ownerY); // removed there
    expect(await workspace()).toBe(ownerX);
    await asUser(member, crypto.randomUUID());
    expect(await workspace()).toBe(ownerX);
    await asUser(member, "not-a-uuid");
    expect(await workspace()).toBe(ownerX);
    await asUser(ownerY, ownerX);
    expect(await workspace()).toBe(ownerY);
    await asServer();
  });

  it("an owner without a company to work for stays in their own space", async () => {
    await asUser(ownerX);
    expect(await workspace()).toBe(ownerX);
    await asServer();
  });

  it("the switcher lists the own space and the companies, never a removed one", async () => {
    await asServer();
    await db.query(`update profiles set company_name = 'X s.r.o.' where id = $1`, [ownerX]);
    await asUser(member);
    const spaces = await rows<{ space_id: string; role: string; company_name: string | null }>(
      `select space_id, role, company_name from my_spaces()`,
    );
    expect(spaces[0]).toMatchObject({ space_id: member, role: "owner" });
    expect(spaces.map((s) => s.space_id)).toEqual(expect.arrayContaining([ownerX, ownerZ]));
    expect(spaces.map((s) => s.space_id)).not.toContain(ownerY);
    expect(spaces.find((s) => s.space_id === ownerX)?.company_name).toBe("X s.r.o.");
    await asServer();
  });

  it("no policy depends on the active space any more", async () => {
    await asServer();
    const left = await rows<{ tablename: string; policyname: string }>(
      `select tablename, policyname from pg_policies
       where coalesce(qual, '') like '%current_workspace_id%'
          or coalesce(with_check, '') like '%current_workspace_id%'`,
    );
    expect(left.map((p) => `${p.tablename}.${p.policyname}`)).toEqual([]);
  });
});

describe("rights go with the row's company", () => {
  it("view_all in one company never opens the deals of another", async () => {
    await asServer();
    const stage = (
      await one<{ id: string }>(
        `select id from pipeline_stages where user_id = $1 order by position limit 1`,
        [ownerZ],
      )
    ).id;
    await db.query(
      `insert into deals (user_id, stage_id, title, assignee_id) values ($1, $2, 'Z deal', $1)`,
      [ownerZ, stage],
    );
    // Active in X (all rights there), the row is Z's where only "view" holds.
    await asUser(member, ownerX);
    expect((await rows(`select 1 from deals where user_id = $1`, [ownerZ])).length).toBe(0);
    await asUser(member, ownerZ);
    expect((await rows(`select 1 from deals where user_id = $1`, [ownerZ])).length).toBe(0);
    await asServer();
  });

  it("a worker in a company has only the rights granted there", async () => {
    await asServer();
    await db.query(`insert into contacts (user_id, company_name) values ($1, 'Z client')`, [
      ownerZ,
    ]);
    // Only "pipeline: view" in Z: no contacts, no finance, nothing to write.
    await asUser(member, ownerZ);
    expect(await workspace()).toBe(ownerZ);
    expect((await rows(`select 1 from contacts where user_id = $1`, [ownerZ])).length).toBe(0);
    await expect(
      db.query(`insert into contacts (user_id, company_name) values ($1, 'Mine now')`, [ownerZ]),
    ).rejects.toThrow();
    const stage = await rows(`select id from pipeline_stages where user_id = $1 limit 1`, [ownerZ]);
    expect(stage.length).toBe(1);
    await expect(
      db.query(`insert into deals (user_id, stage_id, title) values ($1, $2, 'Mine now')`, [
        ownerZ,
        (stage[0] as { id: string }).id,
      ]),
    ).rejects.toThrow();
    const rights = async (section: string, action: string) =>
      (
        await one<{ ok: boolean }>(`select has_permission($1, $2, $3) as ok`, [
          ownerZ,
          section,
          action,
        ])
      ).ok;
    expect(await rights("pipeline", "view")).toBe(true);
    expect(await rights("pipeline", "create")).toBe(false);
    expect(await rights("contacts", "view")).toBe(false);
    expect(await rights("finance", "view")).toBe(false);
    await asServer();
  });

  it("a member still reads its company's rows whatever space is active (the app filters)", async () => {
    await asServer();
    await db.query(`insert into contacts (user_id, company_name) values ($1, 'X client')`, [
      ownerX,
    ]);
    await asUser(member, member);
    expect((await rows(`select 1 from contacts where user_id = $1`, [ownerX])).length).toBe(1);
    await asServer();
  });

  it("functions answer for the company of the row", async () => {
    await asUser(member, ownerX);
    const check = async (space: string, section: string, action: string) =>
      (
        await one<{ ok: boolean }>(`select has_permission($1, $2, $3) as ok`, [
          space,
          section,
          action,
        ])
      ).ok;
    expect(await check(ownerX, "finance", "view")).toBe(true);
    expect(await check(ownerY, "finance", "view")).toBe(false);
    expect(await check(ownerZ, "pipeline", "view_all")).toBe(false);
    const hasAccess = await one<{ ok: boolean }>(
      `select has_section_access($1, 'contacts', 'view') as ok`,
      [ownerY],
    );
    expect(hasAccess.ok).toBe(false);
    await asServer();
  });
});

describe("short id", () => {
  it("every account gets one: six characters without look-alikes, unique", async () => {
    await asServer();
    const ids = await rows<{ public_id: string }>(`select public_id from profiles`);
    expect(ids.length).toBeGreaterThan(3);
    for (const { public_id } of ids) expect(public_id).toMatch(/^[2-9A-HJKMNP-TV-Z]{6}$/);
    expect(new Set(ids.map((r) => r.public_id)).size).toBe(ids.length);
  });

  it("nobody changes it, not from the app and not from the server", async () => {
    await asServer();
    const { public_id: before } = await one<{ public_id: string }>(
      `select public_id from profiles where id = $1`,
      [ownerX],
    );
    await asUser(ownerX);
    await db.query(`update profiles set public_id = 'ABCDEF' where id = $1`, [ownerX]);
    await asServer();
    await db.query(`update profiles set public_id = 'ABCDEG' where id = $1`, [ownerX]);
    const { public_id: after } = await one<{ public_id: string }>(
      `select public_id from profiles where id = $1`,
      [ownerX],
    );
    expect(after).toBe(before);
  });

  it("the owner names the company; the name is checked", async () => {
    await asUser(ownerZ);
    await db.query(`update profiles set company_name = 'Zeta' where id = $1`, [ownerZ]);
    await expect(
      db.query(`update profiles set company_name = $2 where id = $1`, [ownerZ, "x".repeat(81)]),
    ).rejects.toThrow();
    await asServer();
  });
});

// -----------------------------------------------------------------------------
// -----------------------------------------------------------------------------
// The sweep
// -----------------------------------------------------------------------------

const sweepTargets = () => sweepTargetsOf(session);

/** The rows of space `owner` in a target, without the ones naming `account` itself. */
function ofSpace(target: Target, owner: string, account?: string): string {
  const where = `"${target.ownerColumn}" = '${owner}'::uuid`;
  return target.personal && account
    ? `${where} and "user_id" is distinct from '${account}'::uuid`
    : where;
}

const targetName = (target: Target) => `${target.table}.${target.ownerColumn}`;

describe("isolation sweep: a space the account does not belong to", () => {
  let targets: Target[] = [];
  const seeded = new Set<string>();

  beforeAll(async () => {
    targets = await sweepTargets();
    await asServer();
    // A throw-away database: checks off, triggers and foreign keys off for the
    // seed, so every table gets one row of space Y however its rules look.
    await dropCheckConstraints(session, db);
    await db.exec(`set session_replication_role = replica`);
    for (const target of targets) {
      if (ONE_PER_ACCOUNT.has(target.table) && !target.personal) {
        seeded.add(targetName(target));
        continue;
      }
      try {
        await db.exec(target.insertSql(ownerY));
        seeded.add(targetName(target));
      } catch {
        // Reported by the coverage check below.
      }
    }
    await db.exec(`set session_replication_role = origin`);
  }, 120_000);

  it("covers the tables (the seed did not silently skip them)", () => {
    const missing = targets.map(targetName).filter((name) => !seeded.has(name));
    expect(missing).toEqual([]);
    expect(targets.length).toBeGreaterThan(60);
    // The company side of the tables that also name an account is swept too.
    expect(targets.map(targetName)).toEqual(
      expect.arrayContaining(["workers.owner_id", "memberships.space_id"]),
    );
  });

  // Removed from Y (a member of X and Z), and a stranger who never worked there.
  it.each([
    ["a removed worker", () => member],
    ["a stranger", () => stranger],
  ])(
    "%s sees nothing, changes nothing, deletes nothing and inserts nothing",
    async (_who, persona) => {
      const account = persona();
      const leaks: string[] = [];
      for (const target of targets) {
        const where = ofSpace(target, ownerY, account);
        await asServer();
        const before = await rows(
          `select to_jsonb(t) as row from public."${target.table}" t where ${where}`,
        );
        // Asking for Y.
        await asUser(account, ownerY);
        const visible = await db
          .query<{ n: number }>(
            `select count(*)::int as n from public."${target.table}" where ${where}`,
          )
          .then((result) => result.rows[0]?.n ?? 0)
          .catch(() => 0);
        if (visible > 0) leaks.push(`${targetName(target)}: select`);
        const updated = await db
          .query(
            `update public."${target.table}" set "${target.ownerColumn}" = "${target.ownerColumn}" where ${where}`,
          )
          .then((result) => result.affectedRows ?? 0)
          .catch(() => 0);
        if (updated > 0) leaks.push(`${targetName(target)}: update`);
        const deleted = await db
          .query(`delete from public."${target.table}" where ${where}`)
          .then((result) => result.affectedRows ?? 0)
          .catch(() => 0);
        if (deleted > 0) leaks.push(`${targetName(target)}: delete`);
        const inserted = await db
          .query(target.insertSql(ownerY))
          .then(() => "inserted" as const)
          .catch((error: { code?: string }) => error.code ?? "error");
        // A foreign key or uniqueness error means the policies let the row through.
        if (inserted === "inserted" || inserted === "23503" || inserted === "23505") {
          leaks.push(`${targetName(target)}: insert (${inserted})`);
        }
        await asServer();
        const after = await rows(
          `select to_jsonb(t) as row from public."${target.table}" t where ${where}`,
        );
        if (JSON.stringify(after) !== JSON.stringify(before))
          leaks.push(`${targetName(target)}: changed`);
      }
      expect(leaks).toEqual([]);
    },
    120_000,
  );

  it("the space's own people do see the rows (the sweep is not empty-handed)", async () => {
    await asUser(ownerY, ownerY);
    let ownerSees = 0;
    for (const target of targets) {
      const n = await db
        .query<{ n: number }>(
          `select count(*)::int as n from public."${target.table}" where "${target.ownerColumn}" = $1`,
          [ownerY],
        )
        .then((result) => result.rows[0]?.n ?? 0)
        // Server-only tables refuse the client outright.
        .catch(() => 0);
      if (n > 0) ownerSees += 1;
    }
    expect(ownerSees).toBeGreaterThan(40);
    // An active worker of Y with every right sees the shared sections.
    await asUser(workerOfY, ownerY);
    for (const table of [
      "contacts",
      "deals",
      "transactions",
      "invoices",
      "calendar_events",
      "milestones",
    ]) {
      const { n } = await one<{ n: number }>(
        `select count(*)::int as n from public."${table}" where user_id = $1`,
        [ownerY],
      );
      expect(n, table).toBeGreaterThan(0);
    }
    await asServer();
  });

  it("the client's functions refuse the space too, and change nothing there", async () => {
    await asServer();
    const idOf = async (table: string, column = "user_id") =>
      (
        await one<{ id: string }>(
          `select id from public."${table}" where "${column}" = $1 limit 1`,
          [ownerY],
        )
      ).id;
    const yWorker = (
      await one<{ id: string }>(`select id from workers where owner_id = $1 and user_id = $2`, [
        ownerY,
        workerOfY,
      ])
    ).id;
    const [yInvoice, yContact, yTable, yDeal, yChannel, yGroup, yInvite] = await Promise.all([
      idOf("invoices"),
      idOf("contacts"),
      idOf("contact_tables"),
      idOf("deals"),
      idOf("chat_channels", "owner_id"),
      idOf("worker_groups", "owner_id"),
      idOf("worker_invites", "owner_id"),
    ]);
    const snapshot = async () => {
      await asServer();
      const parts: string[] = [];
      for (const target of targets) {
        const found = await rows(
          `select to_jsonb(t) as row from public."${target.table}" t
           where "${target.ownerColumn}" = '${ownerY}'::uuid order by 1::text`,
        );
        parts.push(`${target.table}:${JSON.stringify(found)}`);
      }
      return parts.join("\n");
    };
    const before = await snapshot();

    // Each call either fails or answers nothing: no row, false, null or zero.
    const calls: Array<[string, unknown[]]> = [
      [`select * from company_worker($1)`, [yWorker]],
      [`select * from company_worker_impact($1)`, [yWorker]],
      [`select * from company_visible_worker_ids_in($1)`, [ownerY]],
      [`select company_can_edit_worker($1)`, [yWorker]],
      [`select worker_documents_own($1)`, [yWorker]],
      [`select crm_task_target_visible($1, $2, $3)`, [ownerY, yDeal, yContact]],
      [`select is_workspace_member($1, $2)`, [ownerY, workerOfY]],
      [`select has_section_access($1, 'finance', 'view')`, [ownerY]],
      [`select has_permission($1, 'contacts', 'view')`, [ownerY]],
      [`select is_space_member($1)`, [ownerY]],
      [`select chat_is_member($1)`, [yChannel]],
      [`select * from worker_seats($1)`, [ownerY]],
      [`select * from my_worker_invites($1)`, [ownerY]],
      [`select company_update_worker($1, '{"job_title": "Taken"}'::jsonb)`, [yWorker]],
      [`select company_set_group_member($1, $2, true)`, [yWorker, yGroup]],
      [`select * from company_remove_worker($1, null)`, [yWorker]],
      [`select record_worker_payment($1, 1, now(), null)`, [yWorker]],
      // Rewards (28.2): nobody outside the space prices, adds, pays or reads anything.
      [`select reward_can_manage($1, $2)`, [ownerY, yWorker]],
      [`select reward_manager_in($1)`, [ownerY]],
      [`select reward_set_price('deal', $1, 100, 'CZK')`, [yDeal]],
      [`select reward_add_manual($1, 100, 'CZK', current_date, 'x', null, null)`, [yWorker]],
      [
        `select reward_payout_create($1, array[gen_random_uuid()], current_date, null, 'x')`,
        [yWorker],
      ],
      [
        `select * from reward_totals(now() - interval '1 year', now() + interval '1 day', $1)`,
        [yWorker],
      ],
      [`select start_work_session($1)`, [yWorker]],
      [`select pause_work_session($1)`, [yWorker]],
      [`select issue_invoice($1)`, [yInvoice]],
      [`select mark_invoice_paid($1)`, [yInvoice]],
      [`select cancel_invoice($1)`, [yInvoice]],
      [`select move_contact($1, $2, '{}'::jsonb)`, [yContact, yTable]],
      [`select remove_contact_table($1, null)`, [yTable]],
      [`select link_deal_to_booked_meeting($1)`, [yDeal]],
      [`select chat_mark_read($1, now())`, [yChannel]],
      [`select chat_set_member_flags($1, true, true)`, [yChannel]],
      [`select chat_set_muted_all($1, true)`, [yChannel]],
      [`select chat_open_direct($1)`, [yWorker]],
      [`select space_leave($1)`, [ownerY]],
      [`select worker_invite_respond($1, true)`, [yInvite]],
      [`select chat_member_token($1)`, [ownerY]],
      [`select chat_direct_peer_gone($1)`, [yChannel]],
      // Storage: the files of the space by their path.
      [`select invoice_pdf_readable($1)`, [`${ownerY}/${yInvoice}.pdf`]],
      [`select worker_document_object_access($1, false)`, [`${ownerY}/${yWorker}/${yInvoice}`]],
      [`select worker_document_object_access($1, true)`, [`${ownerY}/${yWorker}/${yInvoice}`]],
      [`select worker_avatar_writable($1)`, [`${ownerY}/${yWorker}/avatar`]],
      [
        `select chat_attachment_uploadable($1)`,
        [`${ownerY}/${crypto.randomUUID()}/${crypto.randomUUID()}`],
      ],
    ];
    const nothing = (value: unknown) =>
      value === null ||
      value === false ||
      value === 0 ||
      value === "" ||
      (Array.isArray(value) && value.length === 0);
    const leaks: string[] = [];
    // Removed from Y, and a stranger who never worked there.
    for (const account of [member, stranger]) {
      for (const [sql, params] of calls) {
        await asUser(account, ownerY);
        const answer = await db
          .query<Row>(sql, params as never)
          .then((result) => result.rows)
          .catch(() => null);
        if (answer && answer.some((row) => Object.values(row).some((value) => !nothing(value)))) {
          leaks.push(
            `${account === member ? "removed" : "stranger"}: ${sql} → ${JSON.stringify(answer)}`,
          );
        }
      }
    }
    expect(leaks).toEqual([]);
    expect(await snapshot()).toBe(before);
  }, 120_000);

  it("the space's files in storage stay closed too", async () => {
    await asServer();
    const yWorker = (
      await one<{ id: string }>(`select id from workers where owner_id = $1 and user_id = $2`, [
        ownerY,
        workerOfY,
      ])
    ).id;
    const yMessage = (
      await one<{ id: string }>(`select id from chat_messages where owner_id = $1 limit 1`, [
        ownerY,
      ])
    ).id;
    const buckets = await rows<{ id: string; public: boolean }>(
      `select id, public from storage.buckets order by id`,
    );
    expect(buckets.length).toBeGreaterThan(5);
    // Every path shape the buckets use, under Y's folder.
    const names = [
      `${ownerY}/${crypto.randomUUID()}.pdf`,
      `${ownerY}/${yWorker}/${crypto.randomUUID()}`,
      `${ownerY}/${yWorker}/avatar`,
      `${ownerY}/${yMessage}/${crypto.randomUUID()}`,
      `${ownerY}/company-logo`,
    ];
    for (const bucket of buckets) {
      for (const name of names) {
        await db.query(`insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)`, [
          bucket.id,
          name,
          ownerY,
        ]);
      }
    }
    const like = `${ownerY}/%`;
    const before = await rows(
      `select bucket_id, name from storage.objects where name like $1 order by 1, 2`,
      [like],
    );
    const leaks: string[] = [];
    for (const account of [member, stranger]) {
      await asUser(account, ownerY);
      const seen = await rows<{ bucket_id: string }>(
        `select bucket_id from storage.objects where name like $1`,
        [like],
      );
      // Public buckets are read by address anyway; their writes still are Y's only.
      for (const row of seen) {
        if (!buckets.find((bucket) => bucket.id === row.bucket_id)?.public)
          leaks.push(`${row.bucket_id}: select`);
      }
      const updated = await db
        .query(`update storage.objects set name = name where name like $1`, [like])
        .then((result) => result.affectedRows ?? 0)
        .catch(() => 0);
      if (updated > 0) leaks.push(`update ${updated}`);
      const deleted = await db
        .query(`delete from storage.objects where name like $1`, [like])
        .then((result) => result.affectedRows ?? 0)
        .catch(() => 0);
      if (deleted > 0) leaks.push(`delete ${deleted}`);
      for (const bucket of buckets) {
        for (const name of names) {
          const inserted = await db
            .query(`insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)`, [
              bucket.id,
              `${name}-${account}`,
              account,
            ])
            .then(() => true)
            .catch(() => false);
          if (inserted) leaks.push(`${bucket.id}: insert ${name}`);
        }
      }
    }
    await asServer();
    expect(leaks).toEqual([]);
    expect(
      await rows(`select bucket_id, name from storage.objects where name like $1 order by 1, 2`, [
        like,
      ]),
    ).toEqual(before);
  });

  it("the space's functions give nothing away either", async () => {
    await asUser(member, ownerY);
    const tree = await rows(`select id from company_tree()`);
    const yWorkers = await (async () => {
      await asServer();
      return rows<{ id: string }>(`select id from workers where owner_id = $1`, [ownerY]);
    })();
    expect(tree.map((r) => r.id)).not.toEqual(expect.arrayContaining(yWorkers.map((w) => w.id)));
    await asUser(member, ownerY);
    await expect(db.query(`select * from current_plan($1)`, [ownerY])).rejects.toThrow();
    const spaces = await rows<{ space_id: string }>(`select space_id from my_spaces()`);
    expect(spaces.map((s) => s.space_id)).not.toContain(ownerY);
    await asServer();
  });
});

// -----------------------------------------------------------------------------
// Grady's changes (26.2): the record of an action is the server's to write;
// its owner reads it, nobody else, and the client changes none of it.
// -----------------------------------------------------------------------------

describe("grady_actions", () => {
  it("the owner reads their own actions and the client writes none", async () => {
    await asServer();
    const { id } = await one<{ id: string }>(
      `insert into grady_actions (user_id, space_id, tool, risk, status, input)
       values ($1, $2, 'create_task', 'instant', 'done', '{}') returning id`,
      [workerOfY, ownerY],
    );
    await asUser(workerOfY, ownerY);
    expect((await rows(`select id from grady_actions where id = $1`, [id])).length).toBe(1);
    await expect(
      db.query(
        `insert into grady_actions (user_id, space_id, tool, risk) values ($1, $2, 'x_tool', 'instant')`,
        [workerOfY, ownerY],
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.query(`update grady_actions set status = 'undone' where id = $1`, [id]),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query(`delete from grady_actions where id = $1`, [id])).rejects.toThrow(
      /permission denied/,
    );
    // The owner of the space does not read their worker's conversation with Grady.
    await asUser(ownerY, ownerY);
    expect((await rows(`select id from grady_actions where id = $1`, [id])).length).toBe(0);
    await asServer();
    expect(
      (await one<{ status: string }>(`select status from grady_actions where id = $1`, [id]))
        .status,
    ).toBe("done");
  });
});

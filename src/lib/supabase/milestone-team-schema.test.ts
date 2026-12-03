// @vitest-environment node
//
// Tasks of milestones for the team (step 34.1) in the real migrations on
// PGlite: who sees and changes a milestone (the whole company, people and
// groups, the author, private), always within the Milestones right; the
// assignee of a task sees it with what is above and below it even without
// the right, ticks it and changes its description and due date, nothing
// else; an assignee is a member of the space, stamped by the database, and
// leaving the company frees the open tasks; sharing only through the
// functions; search and move_task() follow. And step 28.3 checked again: a
// folder of notes shared with a group reaches every new note in it and
// every new member of the group at once.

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
let editor: string; // milestones: view + update
let reader: string; // milestones: view
let doer: string; // no milestones right at all
let stranger: string;
let editorWorker: string;
let readerWorker: string;
let doerWorker: string;
let team: string;

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function asUser(uid: string, space: string = owner) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.headers', $1, false)`, [
    JSON.stringify({ "x-gradus-space": space }),
  ]);
  await db.exec(`set role authenticated`);
}
async function asServer() {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.headers', '', false);`,
  );
}
async function as<T>(uid: string, run: () => Promise<T>): Promise<T> {
  await asUser(uid);
  try {
    return await run();
  } finally {
    await asServer();
  }
}
async function createAuthUser() {
  const { id } = await one<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, '{"locale":"cs"}') returning id`,
    [`${crypto.randomUUID()}@example.com`],
  );
  return id;
}
async function hire(account: string, name: string, rights: Array<[string, string]>) {
  await asServer();
  const { id } = await one<{ id: string }>(
    `insert into workers (owner_id, user_id, name, status) values ($1, $2, $3, 'active') returning id`,
    [owner, account, name],
  );
  for (const [section, action] of rights) {
    await db.query(
      `insert into worker_permission_grants (owner_id, worker_id, section, action, allowed)
       values ($1, $2, $3, $4, true)
       on conflict (worker_id, section, action) do update set allowed = true`,
      [owner, id, section, action],
    );
  }
  return id;
}
async function milestone(uid: string, title: string) {
  return as(uid, async () =>
    (
      await one<{ id: string }>(
        `insert into milestones (user_id, title) values ($1, $2) returning id`,
        [owner, title],
      )
    ).id,
  );
}
async function task(
  uid: string,
  milestoneId: string,
  title: string,
  extra: { parent?: string; assignee?: string } = {},
) {
  return as(uid, async () =>
    (
      await one<{ id: string }>(
        `insert into tasks (user_id, milestone_id, title, parent_task_id, assignee_id)
         values ($1, $2, $3, $4, $5) returning id`,
        [owner, milestoneId, title, extra.parent ?? null, extra.assignee ?? null],
      )
    ).id,
  );
}
async function sees(uid: string, table: "milestones" | "tasks", id: string) {
  return as(uid, async () => (await rows(`select id from ${table} where id = $1`, [id])).length > 0);
}
async function changes(uid: string, sql: string, params: unknown[]) {
  return as(uid, async () => (await db.query(sql, params as never)).affectedRows ?? 0);
}

beforeAll(async () => {
  db = new PGlite({ extensions: PGLITE_EXTENSIONS });
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await createAuthUser(); // the very first account owns the app
  owner = await createAuthUser();
  editor = await createAuthUser();
  reader = await createAuthUser();
  doer = await createAuthUser();
  stranger = await createAuthUser();
  editorWorker = await hire(editor, "Edita", [
    ["milestones", "view"],
    ["milestones", "update"],
  ]);
  readerWorker = await hire(reader, "Radek", [["milestones", "view"]]);
  doerWorker = await hire(doer, "Dora", []);
  await asServer();
  team = (
    await one<{ id: string }>(
      `insert into worker_groups (owner_id, name) values ($1, 'Marketing') returning id`,
      [owner],
    )
  ).id;
  await db.query(
    `insert into worker_group_members (group_id, worker_id, owner_id) values ($1, $2, $3)`,
    [team, readerWorker, owner],
  );
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("who sees a milestone", () => {
  it("a new milestone of the owner: the company reads it, only the owner changes it", async () => {
    const m = await milestone(owner, "Týden 49");
    const t = await task(owner, m, "Natočit video");
    const { company_access, created_by } = await one<{ company_access: string; created_by: string }>(
      `select company_access, created_by from milestones where id = $1`,
      [m],
    );
    expect(company_access).toBe("viewer");
    expect(created_by).toBe(owner);
    expect(await sees(editor, "milestones", m)).toBe(true);
    expect(await sees(reader, "tasks", t)).toBe(true);
    // Within the right: the worker without the Milestones right sees nothing.
    expect(await sees(doer, "milestones", m)).toBe(false);
    expect(await sees(stranger, "milestones", m)).toBe(false);
    // A viewer of the company does not change it, even with the right to change milestones.
    expect(await changes(editor, `update milestones set title = 'X' where id = $1`, [m])).toBe(0);
    expect(await changes(editor, `update tasks set status = 'done' where id = $1`, [t])).toBe(0);
    await expect(
      as(editor, () => db.query(`select move_task($1, null, 0)`, [t])),
    ).rejects.toThrow(/forbidden/);
  });

  it("milestones made before 34.1 keep what the section right gave (the company edits)", async () => {
    await asServer();
    const { id } = await one<{ id: string }>(
      `insert into milestones (user_id, title) values ($1, 'Starý') returning id`,
      [owner],
    );
    expect((await one<{ company_access: string }>(`select company_access from milestones where id = $1`, [id])).company_access).toBe("editor");
    expect(await changes(editor, `update milestones set title = 'Starý 2' where id = $1`, [id])).toBe(1);
    expect(await changes(reader, `update milestones set title = 'Starý 3' where id = $1`, [id])).toBe(0);
  });

  it("the owner's default for new milestones decides their company access", async () => {
    await as(owner, () =>
      db.query(`update user_settings set milestone_default_access = 'editor' where user_id = $1`, [owner]),
    );
    const m = await milestone(owner, "Spolu");
    expect(await changes(editor, `update milestones set title = 'Spolu 2' where id = $1`, [m])).toBe(1);
    await as(owner, () =>
      db.query(`update user_settings set milestone_default_access = 'viewer' where user_id = $1`, [owner]),
    );
  });

  it("the author edits their own milestone; the company reads it", async () => {
    const m = await milestone(editor, "Kampaň");
    expect(await sees(editor, "milestones", m)).toBe(true);
    expect(await changes(editor, `update milestones set title = 'Kampaň 2' where id = $1`, [m])).toBe(1);
    const t = await task(editor, m, "Banner");
    expect(await sees(reader, "tasks", t)).toBe(true);
    expect(await sees(owner, "tasks", t)).toBe(true);
    const role = await as(editor, () => one<{ role: string; can_share: boolean; author: boolean }>(
      `select role, can_share, author from milestone_my_role($1)`, [m],
    ));
    expect(role).toEqual({ role: "editor", can_share: true, author: true });
  });

  it("private, then shared with a person and a group, through the functions only", async () => {
    const m = await milestone(owner, "Tajný");
    await as(owner, () => db.query(`select milestone_share_remove($1, null)`, [m]));
    expect(await sees(reader, "milestones", m)).toBe(false);
    expect(await sees(editor, "milestones", m)).toBe(false);

    await as(owner, () => db.query(`select milestone_share_set($1, 'member', $2, 'editor')`, [m, editor]));
    expect(await changes(editor, `update milestones set title = 'Tajný 2' where id = $1`, [m])).toBe(1);
    expect(await sees(reader, "milestones", m)).toBe(false);

    await as(owner, () => db.query(`select milestone_share_set($1, 'group', $2, 'viewer')`, [m, team]));
    expect(await sees(reader, "milestones", m)).toBe(true);

    const access = await as(reader, () =>
      rows<{ entry: string; target_kind: string; role: string }>(
        `select entry, target_kind, role from milestone_access_list($1)`,
        [m],
      ),
    );
    expect(access.map((a) => `${a.entry}:${a.target_kind}:${a.role}`).sort()).toEqual([
      "owner:member:owner",
      "share:group:viewer",
      "share:member:editor",
    ]);
    // Nobody writes a share or the access directly; a reader may not share.
    await expect(
      as(editor, () =>
        db.query(
          `insert into milestone_shares (space_id, milestone_id, target_kind, target_user_id, role)
           values ($1, $2, 'member', $3, 'editor')`,
          [owner, m, reader],
        ),
      ),
    ).rejects.toThrow();
    expect(await changes(owner, `update milestones set company_access = 'editor' where id = $1`, [m])).toBe(1);
    expect((await one<{ company_access: string }>(`select company_access from milestones where id = $1`, [m])).company_access).toBe("none");
    await expect(
      as(reader, () => db.query(`select milestone_share_set($1, 'space', null, 'editor')`, [m])),
    ).rejects.toThrow(/milestone_share_denied/);
    await expect(
      as(owner, () => db.query(`select milestone_share_set($1, 'member', $2, 'viewer')`, [m, stranger])),
    ).rejects.toThrow(/milestone_share_target/);
  });
});

describe("the assignee of a task", () => {
  let m: string;
  let parent: string;
  let mine: string;
  let below: string;
  let sibling: string;

  beforeAll(async () => {
    m = await milestone(owner, "Marketing týden");
    await as(owner, () => db.query(`select milestone_share_remove($1, null)`, [m]));
    parent = await task(owner, m, "Video");
    mine = await task(owner, m, "Natočit", { parent, assignee: doer });
    below = await task(owner, m, "Světla", { parent: mine });
    sibling = await task(owner, m, "Zveřejnit", { parent });
  });

  it("is stamped by the database and must be a member of the space", async () => {
    const row = await one<{ assigned_by: string; assigned_at: string | null }>(
      `select assigned_by, assigned_at from tasks where id = $1`,
      [mine],
    );
    expect(row.assigned_by).toBe(owner);
    expect(row.assigned_at).not.toBeNull();
    await expect(task(owner, m, "Cizí", { assignee: stranger })).rejects.toThrow(/task_assignee_invalid/);
    await expect(
      as(owner, () =>
        db.query(`update tasks set assigned_by = $2 where id = $1 returning assigned_by`, [mine, stranger]),
      ),
    ).resolves.toMatchObject({ rows: [{ assigned_by: owner }] });
  });

  it("sees the task, what is above and below it and the milestone, without the Milestones right", async () => {
    expect(await sees(doer, "tasks", mine)).toBe(true);
    expect(await sees(doer, "tasks", parent)).toBe(true);
    expect(await sees(doer, "tasks", below)).toBe(true);
    expect(await sees(doer, "milestones", m)).toBe(true);
    expect(await sees(doer, "tasks", sibling)).toBe(false);
    // The private milestone stays hidden from the others.
    expect(await sees(reader, "tasks", mine)).toBe(false);
    const role = await as(doer, () => one<{ role: string }>(`select role from milestone_my_role($1)`, [m]));
    expect(role.role).toBe("assignee");
    // Nothing more: not who else the milestone is shared with (K34).
    const access = await as(doer, () => rows(`select entry from milestone_access_list($1)`, [m]));
    expect(access).toHaveLength(0);
  });

  it("ticks it and changes its description and due date, nothing else", async () => {
    expect(await changes(doer, `update tasks set description = 'Ve 4K', due_date = '2026-12-06' where id = $1`, [mine])).toBe(1);
    await expect(
      as(doer, () => db.query(`update tasks set title = 'Jinak' where id = $1`, [mine])),
    ).rejects.toThrow(/task_assignee_only/);
    await expect(
      as(doer, () => db.query(`update tasks set assignee_id = $2 where id = $1`, [mine, editor])),
    ).rejects.toThrow(/task_assignee_only/);
    // Not the parent above it, nor a task below it that is not theirs.
    expect(await changes(doer, `update tasks set description = 'x' where id = $1`, [parent])).toBe(0);
    expect(await changes(doer, `delete from tasks where id = $1`, [mine])).toBe(0);
    // Ticking with an open subtask is refused as for everybody; then it goes.
    await expect(
      as(doer, () => db.query(`update tasks set status = 'done' where id = $1`, [mine])),
    ).rejects.toThrow(/task_has_open_subtasks/);
    await changes(owner, `update tasks set status = 'done' where id = $1`, [below]);
    expect(await changes(doer, `update tasks set status = 'done' where id = $1`, [mine])).toBe(1);
    const done = await one<{ completed_by: string }>(`select completed_by from tasks where id = $1`, [mine]);
    expect(done.completed_by).toBe(doer);
  });

  it("unticking their task reopens a done parent and milestone it may not change", async () => {
    await changes(owner, `update tasks set status = 'done' where id = $1`, [sibling]);
    await changes(owner, `update tasks set status = 'done' where id = $1`, [parent]);
    await changes(owner, `update milestones set status = 'completed' where id = $1`, [m]);
    expect(await changes(doer, `update tasks set status = 'todo' where id = $1`, [mine])).toBe(1);
    const after = await one<{ parent: string; milestone: string }>(
      `select (select status from tasks where id = $1)::text as parent,
              (select status from milestones where id = $2)::text as milestone`,
      [parent, m],
    );
    expect(after).toEqual({ parent: "in_progress", milestone: "active" });
  });

  it("is found in search without the Milestones right; others do not find a hidden task", async () => {
    const found = await as(doer, () =>
      rows<{ id: string }>(`select id from search_matches('task', 'natocit', '{}', null, 10)`),
    );
    expect(found.map((r) => r.id)).toContain(mine);
    const hidden = await as(reader, () =>
      rows<{ id: string }>(`select id from search_matches('task', 'zverejnit', '{}', null, 10)`),
    );
    expect(hidden.map((r) => r.id)).not.toContain(sibling);
  });

  it("leaving the company frees the person's open tasks", async () => {
    const open = await task(owner, m, "Střih", { assignee: doer });
    await asServer();
    await db.query(`update memberships set status = 'left' where user_id = $1 and space_id = $2`, [doer, owner]);
    const row = await one<{ assignee_id: string | null }>(`select assignee_id from tasks where id = $1`, [open]);
    expect(row.assignee_id).toBeNull();
    expect(await sees(doer, "tasks", mine)).toBe(false);
    await db.query(`update memberships set status = 'active' where user_id = $1 and space_id = $2`, [doer, owner]);
    expect(doerWorker).toBeTruthy();
  });

  it("the owner ends a worker with an open assigned task even in a read-only space (K34)", async () => {
    const extra = await createAuthUser();
    const extraWorker = await hire(extra, "Eva", []);
    const open = await task(owner, m, "Rozhovor", { assignee: extra });
    await asServer();
    await db.query(
      `update subscriptions set trial_ends_at = now() - interval '1 minute' where user_id = $1`,
      [owner],
    );
    try {
      expect((await one<{ ro: boolean }>(`select workspace_read_only($1) as ro`, [owner])).ro).toBe(true);
      // Ending a worker is allowed in a read-only space; the task data stays as it was.
      expect(
        await changes(owner, `update workers set status = 'inactive' where id = $1`, [extraWorker]),
      ).toBe(1);
      expect(await sees(extra, "tasks", open)).toBe(false);
    } finally {
      await asServer();
      await db.query(
        `update subscriptions set trial_ends_at = now() + interval '14 days' where user_id = $1`,
        [owner],
      );
    }
  });
});

describe("step 28.3 again: a folder of notes shared with a group, once for all", () => {
  it("every new note in it and every new member of the group get access at once", async () => {
    const folder = await as(owner, async () =>
      (
        await one<{ id: string }>(
          `insert into note_folders (space_id, name) values ($1, 'Marketing') returning id`,
          [owner],
        )
      ).id,
    );
    await as(owner, () =>
      db.query(`select note_share_set(null, $1, 'group', $2, 'editor', false)`, [folder, team]),
    );
    // A note made later in the folder (as the app, Grady and the connector make it).
    const note = await as(owner, async () =>
      (
        await one<{ id: string }>(
          `insert into notes (user_id, space_id, folder_id, title, content_text)
           values ($1, $2, $3, 'Plán kampaně', 'Plán kampaně') returning id`,
          [owner, owner, folder],
        )
      ).id,
    );
    const readerSees = await as(reader, async () => (await rows(`select id from notes where id = $1`, [note])).length);
    expect(readerSees).toBe(1);
    // A member of the group writes a note into the folder: the others see it too.
    const own = await as(reader, async () =>
      (
        await one<{ id: string }>(
          `insert into notes (user_id, space_id, folder_id, title, content_text)
           values ($1, $2, $3, 'Nápady', 'Nápady') returning id`,
          [reader, owner, folder],
        )
      ).id,
    );
    expect(await as(owner, async () => (await rows(`select id from notes where id = $1`, [own])).length)).toBe(1);
    // A new member of the group reaches everything in the folder, without another step.
    expect(await as(editor, async () => (await rows(`select id from notes where id = $1`, [note])).length)).toBe(0);
    await asServer();
    await db.query(
      `insert into worker_group_members (group_id, worker_id, owner_id) values ($1, $2, $3)`,
      [team, editorWorker, owner],
    );
    expect(await as(editor, async () => (await rows(`select id from notes where id in ($1, $2)`, [note, own])).length)).toBe(2);
    // Taken out of the group: the folder's notes are gone for them at once.
    await asServer();
    await db.query(`delete from worker_group_members where group_id = $1 and worker_id = $2`, [team, editorWorker]);
    expect(await as(editor, async () => (await rows(`select id from notes where id in ($1, $2)`, [note, own])).length)).toBe(0);
  });
});

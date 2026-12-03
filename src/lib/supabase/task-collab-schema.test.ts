// @vitest-environment node
//
// Comments, files, links, relays and notifications of tasks (step 34.2) in
// the real migrations on PGlite: who reads and writes a task's thread (whoever
// sees the task, by the task's own rules, for all three kinds), what the
// database stamps (author, space, times, mentions, origin), resolution only
// through its function, links and files of a task's folder, relays without
// cycles that block ticking off, the bell for assignment, comments, mentions,
// work asked and done, relays and due dates, never about one's own step; and
// where a record came from (created_via), kept for good.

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
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid,
  created_at timestamptz default now(), metadata jsonb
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
let editor: string; // milestones: view + update; tasks: view all; contacts: view
let reader: string; // milestones: view
let doer: string; // no rights: only the tasks given to them
let stranger: string;
let doerWorker: string;
let milestoneId: string;
let contactId: string;

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function asUser(uid: string, headers: Record<string, string> = {}) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.query(`select set_config('request.headers', $1, false)`, [
    JSON.stringify({ "x-gradus-space": owner, ...headers }),
  ]);
  await db.exec(`set role authenticated`);
}
async function asServer() {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.headers', '', false);`,
  );
}
async function as<T>(
  uid: string,
  run: () => Promise<T>,
  headers: Record<string, string> = {},
): Promise<T> {
  if (headers["x-gradus-via"] && headers["x-gradus-via-key"] === undefined) {
    // The server's own clients send the key with the label (K34).
    const key = (await db.query<{ k: string }>(`select public.server_via_key() as k`)).rows[0]?.k;
    headers = { ...headers, "x-gradus-via-key": key ?? "" };
  }
  await asUser(uid, headers);
  try {
    return await run();
  } finally {
    await asServer();
  }
}
async function fails(uid: string, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await as(uid, () => db.query(sql, params as never));
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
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
async function task(title: string, assignee: string | null = null) {
  return as(
    owner,
    async () =>
      (
        await one<{ id: string }>(
          `insert into tasks (user_id, milestone_id, title, assignee_id) values ($1, $2, $3, $4) returning id`,
          [owner, milestoneId, title, assignee],
        )
      ).id,
  );
}
async function comment(
  uid: string,
  kind: string,
  taskId: string,
  body: string,
  needsAction = false,
) {
  return as(
    uid,
    async () =>
      (
        await one<{ id: string }>(
          `insert into task_comments (task_kind, task_id, body, needs_action) values ($1, $2, $3, $4) returning id`,
          [kind, taskId, body, needsAction],
        )
      ).id,
  );
}
async function notes(user: string, taskId: string) {
  await asServer();
  return rows<{ kind: string; actor_id: string | null; email_state: string }>(
    `select kind, actor_id, email_state from account_notifications
     where user_id = $1 and task_id = $2 order by created_at`,
    [user, taskId],
  );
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
  await hire(editor, "Edita", [
    ["milestones", "view"],
    ["milestones", "update"],
    ["tasks", "view_all"],
    ["contacts", "view"],
  ]);
  await hire(reader, "Radek", [["milestones", "view"]]);
  doerWorker = await hire(doer, "Dora", []);
  milestoneId = await as(
    owner,
    async () =>
      (
        await one<{ id: string }>(
          `insert into milestones (user_id, title) values ($1, 'Marketing') returning id`,
          [owner],
        )
      ).id,
  );
  contactId = await as(
    owner,
    async () =>
      (
        await one<{ id: string }>(
          `insert into contacts (user_id, company_name) values ($1, 'Novák s.r.o.') returning id`,
          [owner],
        )
      ).id,
  );
}, 180_000);

afterAll(async () => {
  await db?.close();
});

describe("comments of a task", () => {
  it("whoever sees the task reads and writes its thread; the database stamps the rest", async () => {
    const t = await task("Natočit video", doer);
    const id = await comment(owner, "milestone", t, `  Prosím **dnes**, <@${editor}>  `);
    await asServer();
    const row = await one<Row>(`select * from task_comments where id = $1`, [id]);
    expect(row.space_id).toBe(owner);
    expect(row.author_id).toBe(owner);
    expect(row.body).toBe(`Prosím **dnes**, <@${editor}>`);
    expect(row.mentions).toEqual([editor]);
    expect(row.via).toBe("app");

    for (const who of [doer, editor, reader]) {
      expect(
        await as(
          who,
          async () => (await rows(`select id from task_comments where id = $1`, [id])).length,
        ),
      ).toBe(1);
    }
    expect(
      await as(
        stranger,
        async () => (await rows(`select id from task_comments where id = $1`, [id])).length,
      ),
    ).toBe(0);
    // The doer has no Milestones right, only their task: they write in its thread.
    await comment(doer, "milestone", t, "Hotovo zítra");
    expect(
      await fails(
        stranger,
        `insert into task_comments (task_kind, task_id, body) values ('milestone', $1, 'x')`,
        [t],
      ),
    ).not.toBe("");
  });

  it("the author edits and deletes their own comment; nobody else; resolution only through the function", async () => {
    const t = await task("Napsat text", doer);
    const id = await comment(owner, "milestone", t, "Zkrať úvod", true);
    const changed = await as(
      editor,
      async () =>
        (await db.query(`update task_comments set body = 'hack' where id = $1`, [id])).affectedRows,
    );
    expect(changed).toBe(0);
    await as(owner, () =>
      db.query(
        `update task_comments set body = 'Zkrať úvod, prosím', resolved_at = now() where id = $1`,
        [id],
      ),
    );
    const edited = await one<Row>(
      `select body, edited_at, resolved_at from task_comments where id = $1`,
      [id],
    );
    expect(edited.body).toBe("Zkrať úvod, prosím");
    expect(edited.edited_at).not.toBeNull();
    expect(edited.resolved_at).toBeNull();

    // The reader sees the task but neither works on it nor wrote the comment.
    expect(await fails(reader, `select public.task_comment_resolve($1)`, [id])).toContain(
      "forbidden",
    );
    await as(doer, () => db.query(`select public.task_comment_resolve($1)`, [id]));
    expect(
      (await one<Row>(`select resolved_by from task_comments where id = $1`, [id])).resolved_by,
    ).toBe(doer);

    await as(owner, () =>
      db.query(`update task_comments set deleted_at = now() where id = $1`, [id]),
    );
    const gone = await one<Row>(`select body, deleted_at from task_comments where id = $1`, [id]);
    expect(gone.body).toBe("");
    expect(gone.deleted_at).not.toBeNull();
    expect(
      await as(
        owner,
        async () =>
          (await db.query(`update task_comments set body = 'znovu' where id = $1`, [id]))
            .affectedRows,
      ),
    ).toBe(0);
  });

  it("works for a sales task by its own rules, and for a task the owner gave a worker", async () => {
    const crm = await as(
      owner,
      async () =>
        (
          await one<{ id: string }>(
            `insert into crm_tasks (user_id, title, due_at, contact_id, assignee_id)
           values ($1, 'Zavolat', now() + interval '1 day', $2, $1) returning id`,
            [owner, contactId],
          )
        ).id,
    );
    const c = await comment(owner, "crm", crm, `Připomeň <@${editor}> a <@${reader}>`);
    // The editor has "tasks: view all" and contacts; the reader has neither.
    expect(
      await as(
        editor,
        async () => (await rows(`select id from task_comments where id = $1`, [c])).length,
      ),
    ).toBe(1);
    expect(
      await as(
        reader,
        async () => (await rows(`select id from task_comments where id = $1`, [c])).length,
      ),
    ).toBe(0);
    expect((await notes(editor, crm)).map((n) => n.kind)).toEqual(["task_mention"]);
    expect(await notes(reader, crm)).toEqual([]);
    // The impersonation for the check gave the request its own account back.
    expect(
      await as(
        owner,
        async () => (await one<{ uid: string }>(`select auth.uid()::text as uid`)).uid,
      ),
    ).toBe(owner);

    const own = await as(
      owner,
      async () =>
        (
          await one<{ id: string }>(
            `insert into worker_tasks (owner_id, worker_id, title, due_date) values ($1, $2, 'Uklidit sklad', current_date + 3) returning id`,
            [owner, doerWorker],
          )
        ).id,
    );
    expect((await notes(doer, own)).map((n) => n.kind)).toEqual(["task_assigned"]);
    await comment(doer, "owner", own, "Na čem začít?");
    expect((await notes(owner, own)).map((n) => n.kind)).toEqual(["task_comment"]);
    expect(
      await as(
        editor,
        async () => (await rows(`select id from task_comments where task_id = $1`, [own])).length,
      ),
    ).toBe(0);
  });
});

describe("the bell", () => {
  it("assignment, comments, mentions and work asked go to the right people, never to the actor", async () => {
    const t = await task("Zveřejnit post", doer);
    expect((await notes(doer, t)).map((n) => n.kind)).toEqual(["task_assigned"]);
    expect(await notes(owner, t)).toEqual([]);

    await comment(owner, "milestone", t, `Mrkni <@${editor}>`, true);
    expect((await notes(doer, t)).map((n) => n.kind)).toEqual(["task_assigned", "task_review"]);
    expect((await notes(editor, t)).map((n) => n.kind)).toEqual(["task_mention"]);
    // A mention of someone who does not see the task reaches nobody.
    await comment(owner, "milestone", t, `<@${stranger}>`);
    expect(await notes(stranger, t)).toEqual([]);

    // The doer answers: the owner (who wrote in the thread) hears about it.
    await comment(doer, "milestone", t, "Opraveno");
    expect((await notes(owner, t)).map((n) => n.kind)).toContain("task_comment");
    const review = await one<{ id: string }>(
      `select id from task_comments where task_id = $1 and needs_action`,
      [t],
    );
    await as(doer, () => db.query(`select public.task_comment_resolve($1)`, [review.id]));
    expect((await notes(owner, t)).map((n) => n.kind)).toContain("task_review_resolved");
    expect((await notes(doer, t)).every((n) => n.email_state === "pending")).toBe(true);

    await as(owner, () =>
      db.query(`update tasks set due_date = current_date + 5 where id = $1`, [t]),
    );
    expect((await notes(doer, t)).map((n) => n.kind)).toContain("task_due_changed");
  });

  it("the daily cron says 'due tomorrow' once per task and due date", async () => {
    const t = await task("Odeslat newsletter", doer);
    await as(owner, () =>
      db.query(
        `update tasks set due_date = (now() at time zone 'Europe/Prague')::date + 1 where id = $1`,
        [t],
      ),
    );
    await asServer();
    await db.query(`select public.task_deadline_notifications()`);
    await db.query(`select public.task_deadline_notifications()`);
    expect((await notes(doer, t)).filter((n) => n.kind === "task_due_soon")).toHaveLength(1);
  });

  it("e-mails: one claim per person and task within the window; released ones wait again", async () => {
    const t = await task("Připravit podklady", doer);
    await comment(owner, "milestone", t, "Jedna");
    await asServer();
    const pending = await rows<{ id: string }>(
      `select id from account_notifications where user_id = $1 and task_id = $2 and email_state = 'pending'`,
      [doer, t],
    );
    const claimed = await one<{ ids: string[] }>(
      `select public.task_email_claim($1, 'milestone', $2, $3) as ids`,
      [doer, t, pending.map((p) => p.id)],
    );
    expect(claimed.ids).toHaveLength(pending.length);
    await comment(owner, "milestone", t, "Dvě");
    await asServer();
    const next = await rows<{ id: string }>(
      `select id from account_notifications where user_id = $1 and task_id = $2 and email_state = 'pending'`,
      [doer, t],
    );
    const again = await one<{ ids: string[] }>(
      `select public.task_email_claim($1, 'milestone', $2, $3) as ids`,
      [doer, t, next.map((p) => p.id)],
    );
    expect(again.ids).toEqual([]);
    await db.query(`select public.task_email_release($1)`, [claimed.ids]);
    expect(
      (
        await one<{ n: number }>(
          `select count(*)::int as n from account_notifications where id = any($1) and email_state = 'pending'`,
          [claimed.ids],
        )
      ).n,
    ).toBe(claimed.ids.length);
    expect(
      await fails(owner, `select public.task_email_claim($1, 'milestone', $2, $3)`, [doer, t, []]),
    ).not.toBe("");
  });
});

describe("links and files", () => {
  it("a link keeps only https and gets its kind from the address", async () => {
    const t = await task("Smlouva", doer);
    const kinds = await as(doer, async () => {
      const out: string[] = [];
      for (const url of [
        "https://drive.google.com/file/d/abc/view",
        "https://docs.google.com/document/d/abc",
        "https://youtu.be/xyz",
        "https://www.figma.com/file/abc",
        "https://www.canva.com/design/abc",
        "https://www.dropbox.com/s/abc",
        "https://example.com/a",
      ]) {
        out.push(
          (
            await one<{ link_kind: string }>(
              `insert into task_links (task_kind, task_id, url, link_kind) values ('milestone', $1, $2, 'web') returning link_kind`,
              [t, url],
            )
          ).link_kind,
        );
      }
      return out;
    });
    expect(kinds).toEqual([
      "google_drive",
      "google_docs",
      "youtube",
      "figma",
      "canva",
      "dropbox",
      "web",
    ]);
    expect(
      await fails(
        doer,
        `insert into task_links (task_kind, task_id, url) values ('milestone', $1, 'http://example.com')`,
        [t],
      ),
    ).not.toBe("");
    expect(
      await fails(
        stranger,
        `insert into task_links (task_kind, task_id, url) values ('milestone', $1, 'https://example.com')`,
        [t],
      ),
    ).not.toBe("");
  });

  it("a file row needs the stored object in the task's own folder", async () => {
    const t = await task("Video", doer);
    const id = crypto.randomUUID();
    const filePath = `${owner}/milestone/${t}/${id}/video.mp4`;
    expect(
      await fails(
        doer,
        `insert into task_attachments (id, task_kind, task_id, path, name, mime, size_bytes) values ($1, 'milestone', $2, $3, 'video.mp4', 'video/mp4', 10)`,
        [id, t, filePath],
      ),
    ).toContain("file_missing");
    await asServer();
    await db.query(
      `insert into storage.objects (bucket_id, name, owner, metadata) values ('task-files', $1, $2, '{"size": 2048, "mimetype": "video/mp4"}')`,
      [filePath, doer],
    );
    const row = await as(doer, () =>
      one<Row>(
        `insert into task_attachments (id, task_kind, task_id, path, name, mime, size_bytes) values ($1, 'milestone', $2, $3, 'video.mp4', 'video/mp4', 10) returning size_bytes, space_id, created_by`,
        [id, t, filePath],
      ),
    );
    expect(Number(row.size_bytes)).toBe(2048);
    expect(row.created_by).toBe(doer);
    const other = crypto.randomUUID();
    expect(
      await fails(
        doer,
        `insert into task_attachments (id, task_kind, task_id, path, name, mime, size_bytes) values ($1, 'milestone', $2, $3, 'x.pdf', 'application/pdf', 1)`,
        [other, t, `${stranger}/milestone/${t}/${other}/x.pdf`],
      ),
    ).not.toBe("");
    // Storage: the stranger reads nothing of the task's folder.
    expect(
      await as(
        stranger,
        async () =>
          (
            await rows(
              `select name from storage.objects where bucket_id = 'task-files' and name = $1`,
              [filePath],
            )
          ).length,
      ),
    ).toBe(0);
    expect(
      await as(
        doer,
        async () =>
          (
            await rows(
              `select name from storage.objects where bucket_id = 'task-files' and name = $1`,
              [filePath],
            )
          ).length,
      ),
    ).toBe(1);
  });
});

describe("relays", () => {
  it("a task waits for its blocker, opens when it is done and closes again when it is reopened", async () => {
    const shoot = await task("Natočit video", editor);
    const publish = await task("Zveřejnit video", doer);
    await as(owner, () =>
      db.query(`select public.task_dependency_set('milestone', $1, 'milestone', $2)`, [
        shoot,
        publish,
      ]),
    );
    expect(
      await fails(owner, `select public.task_dependency_set('milestone', $1, 'milestone', $2)`, [
        publish,
        shoot,
      ]),
    ).toContain("dependency_cycle");
    expect(
      await fails(doer, `update tasks set status = 'done' where id = $1`, [publish]),
    ).toContain("task_blocked");
    expect(
      await as(
        doer,
        async () =>
          await one<{ blockers_open: number; blocker_title: string | null }>(
            `select blockers_open, blocker_title from public.task_badges('milestone', array[$1]::uuid[])`,
            [publish],
          ),
      ),
    ).toEqual({ blockers_open: 1, blocker_title: null });

    await as(editor, () => db.query(`update tasks set status = 'done' where id = $1`, [shoot]));
    expect((await notes(doer, publish)).map((n) => n.kind)).toContain("task_unblocked");
    const ready = await as(doer, () =>
      rows<{ task_id: string }>(
        `select task_id from public.task_unblocked_for_me($1, now() - interval '1 hour')`,
        [owner],
      ),
    );
    expect(ready.map((r) => r.task_id)).toEqual([publish]);

    await as(editor, () => db.query(`update tasks set status = 'todo' where id = $1`, [shoot]));
    expect((await notes(doer, publish)).map((n) => n.kind)).toContain("task_blocked");
    expect(
      await fails(stranger, `select public.task_dependency_set('milestone', $1, 'milestone', $2)`, [
        publish,
        shoot,
      ]),
    ).toContain("not_found");
    // The reader sees both tasks but changes neither.
    expect(
      await fails(reader, `select public.task_dependency_set('milestone', $1, 'milestone', $2)`, [
        publish,
        shoot,
      ]),
    ).toContain("forbidden");
    expect(
      await fails(
        owner,
        `insert into task_dependencies (space_id, blocker_kind, blocker_id, blocked_kind, blocked_id) values ($1, 'milestone', $2, 'milestone', $3)`,
        [owner, publish, shoot],
      ),
    ).not.toBe("");

    await as(owner, () => db.query(`delete from tasks where id = $1`, [shoot]));
    await asServer();
    expect(
      (
        await one<{ n: number }>(
          `select count(*)::int as n from task_dependencies where blocked_id = $1`,
          [publish],
        )
      ).n,
    ).toBe(0);
  });
});

describe("where a record came from", () => {
  it("is stamped from the request on insert and kept on every change", async () => {
    const t = await as(
      owner,
      async () =>
        await one<{ id: string; created_via: string }>(
          `insert into tasks (user_id, milestone_id, title, created_via) values ($1, $2, 'Od Gradyho', 'app') returning id, created_via`,
          [owner, milestoneId],
        ),
      { "x-gradus-via": "grady" },
    );
    expect(t.created_via).toBe("grady");
    await as(owner, () =>
      db.query(`update tasks set title = 'Upraveno', created_via = 'app' where id = $1`, [t.id]),
    );
    expect(
      (await one<Row>(`select created_via from tasks where id = $1`, [t.id])).created_via,
    ).toBe("grady");

    const note = await as(owner, () =>
      one<Row>(
        `insert into notes (user_id, title) values ($1, 'Plán') returning created_via, created_via_client`,
        [owner],
      ),
    );
    expect(note).toEqual({ created_via: "app", created_via_client: null });

    await asServer();
    await db.query(
      `insert into oauth_clients (id, kind, client_name, redirect_uris) values ('client-0000000000001', 'dcr', 'Claude', array['https://claude.ai/cb'])`,
    );
    const grant = await one<{ id: string }>(
      `insert into mcp_grants (user_id, space_id, space_ids, client_id, client_name, level)
       values ($1, $1, array[$1]::uuid[], 'client-0000000000001', 'Claude', 'full') returning id`,
      [owner],
    );
    const viaMcp = await as(
      owner,
      () =>
        one<Row>(
          `insert into contacts (user_id, company_name) values ($1, 'Z konektoru') returning created_via, created_via_client`,
          [owner],
        ),
      { "x-gradus-via": "mcp", "x-gradus-mcp-grant": grant.id },
    );
    expect(viaMcp).toEqual({ created_via: "mcp", created_via_client: "Claude" });
    const c = await comment(owner, "milestone", t.id, "Ahoj");
    expect((await one<Row>(`select via from task_comments where id = $1`, [c])).via).toBe("app");
  });
});

describe("badges and reading", () => {
  it("counts comments, those new since the last visit, open work, files and links", async () => {
    const t = await task("Landing page", doer);
    await comment(owner, "milestone", t, "První");
    await comment(owner, "milestone", t, "K zapracování", true);
    await as(doer, () =>
      db.query(
        `insert into task_links (task_kind, task_id, url) values ('milestone', $1, 'https://figma.com/x')`,
        [t],
      ),
    );
    const before = await as(doer, () =>
      one<Row>(
        `select comments, unread, open_reviews, links, files from public.task_badges('milestone', array[$1]::uuid[])`,
        [t],
      ),
    );
    expect(before).toEqual({ comments: 2, unread: 2, open_reviews: 1, links: 1, files: 0 });
    await as(doer, () => db.query(`select public.task_mark_seen('milestone', $1)`, [t]));
    const after = await as(doer, () =>
      one<Row>(`select unread from public.task_badges('milestone', array[$1]::uuid[])`, [t]),
    );
    expect(after.unread).toBe(0);
    const forStranger = await as(stranger, () =>
      one<Row>(`select comments from public.task_badges('milestone', array[$1]::uuid[])`, [t]),
    );
    expect(forStranger.comments).toBe(0);
  });
});

describe("who sees a task, for mentions and the bell", () => {
  it("lists the people who see it and labels a notification while it is visible", async () => {
    const t = await task("Viditelnost", doer);
    const viewers = await as(owner, () =>
      rows<{ task_viewers: string }>(`select public.task_viewers('milestone', $1)`, [t]),
    );
    const ids = viewers.map((row) => row.task_viewers).sort();
    expect(ids).toEqual([owner, editor, reader, doer].sort());
    expect(await as(stranger, () => rows(`select public.task_viewers('milestone', $1)`, [t]))).toEqual([]);

    const labels = await as(doer, () =>
      rows<{ actor_name: string; task_title: string }>(
        `select actor_name, task_title from public.task_notification_labels(
           array(select id from account_notifications where user_id = $1 and task_id = $2))`,
        [doer, t],
      ),
    );
    expect(labels).toEqual([{ actor_name: expect.any(String), task_title: "Viditelnost" }]);
  });
});


describe("K34: what a client can not do", () => {
  it("a 'grady' header without the server's key is an ordinary step in the app", async () => {
    for (const key of ["", "wrong"]) {
      const t = await as(
        owner,
        () =>
          one<Row>(
            `insert into tasks (user_id, milestone_id, title) values ($1, $2, 'Podvrh Gradyho') returning created_via`,
            [owner, milestoneId],
          ),
        { "x-gradus-via": "grady", "x-gradus-via-key": key },
      );
      expect(t.created_via).toBe("app");
    }
    // The key itself is out of a client's reach.
    expect(await fails(owner, `select public.server_via_key()`)).toMatch(/permission denied/);
    expect(await fails(owner, `select secret from public.server_via_keys`)).toMatch(/permission denied/);
  });

  it("a bare 'mcp' header without a live connection is an ordinary step in the app", async () => {
    const t = await as(
      owner,
      () =>
        one<Row>(
          `insert into tasks (user_id, milestone_id, title) values ($1, $2, 'Podvrh') returning created_via, created_via_client`,
          [owner, milestoneId],
        ),
      { "x-gradus-via": "mcp" },
    );
    expect(t).toEqual({ created_via: "app", created_via_client: null });
    const fake = await as(
      owner,
      () =>
        one<Row>(
          `insert into contacts (user_id, company_name) values ($1, 'Podvrh') returning created_via`,
          [owner],
        ),
      { "x-gradus-via": "mcp", "x-gradus-mcp-grant": crypto.randomUUID() },
    );
    expect(fake.created_via).toBe("app");
  });

  it("a worker who left neither edits their comments nor deletes their files; their mail no longer names the task", async () => {
    const leaver = await createAuthUser();
    await hire(leaver, "Lenka", [["milestones", "view"]]);
    const t = await task("Po odchodu");
    const c = await comment(leaver, "milestone", t, "Můj komentář");
    await comment(owner, "milestone", t, `Ahoj <@${leaver}>`);
    await asServer();
    await db.query(
      `insert into storage.objects (bucket_id, name, owner) values ('task-files', $1, $2)`,
      [`${owner}/milestone/${t}/${crypto.randomUUID()}/a.pdf`, leaver],
    );
    const mention = await one<{ id: string }>(
      `select id from account_notifications where user_id = $1 and task_id = $2 and kind = 'task_mention'`,
      [leaver, t],
    );
    expect(
      (await rows(`select public.task_notifications_visible(array[$1]::uuid[])`, [mention.id]))
        .length,
    ).toBe(1);

    await db.query(`update memberships set status = 'left' where user_id = $1 and space_id = $2`, [
      leaver,
      owner,
    ]);
    await as(leaver, () =>
      db.query(`update task_comments set body = 'Přepsáno' where id = $1`, [c]),
    );
    expect((await one<Row>(`select body from task_comments where id = $1`, [c])).body).toBe(
      "Můj komentář",
    );
    await as(leaver, () =>
      db.query(`delete from storage.objects where bucket_id = 'task-files' and owner = $1`, [
        leaver,
      ]),
    );
    expect(
      (await rows(`select id from storage.objects where owner = $1`, [leaver])).length,
    ).toBe(1);
    expect(
      (await rows(`select public.task_notifications_visible(array[$1]::uuid[])`, [mention.id]))
        .length,
    ).toBe(0);
  });
});

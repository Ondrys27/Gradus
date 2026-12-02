// @vitest-environment node
//
// Quick entries in a deal's history (33.1) on the real migrations (PGlite):
// an entry of a deal without a contact, seen by who sees the deal and written
// by who may update it, changed only by its author or the owner, the guard of
// what a client writes, the mention in the bell, the contact's history, the
// company's activity, the search and the files of an entry.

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
  id uuid primary key default gen_random_uuid(), bucket_id text, name text,
  owner uuid default auth.uid(), created_at timestamptz not null default now()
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
type EntryRow = {
  id: string;
  content: string | null;
  actor_id: string | null;
  edited_at: string | null;
  contact_id: string | null;
  deal_id: string | null;
};

let db: PGlite;
let owner: string;
let stranger: string;
let viewer: string; // pipeline: view only
let editor: string; // pipeline: view and edit
let caller: string; // contacts only, no pipeline
let seer: string; // pipeline: view only, contacts: view and edit

async function rows<T = Row>(sql: string, params?: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, params as never)).rows;
}
async function one<T = Row>(sql: string, params?: unknown[]): Promise<T> {
  return (await rows<T>(sql, params))[0] as T;
}
async function asUser(uid: string) {
  await db.exec(
    `select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`,
  );
}
async function asServer() {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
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
async function addWorker(ownerId: string, userId: string, sections: [string, boolean, boolean][]) {
  const { id } = await one<{ id: string }>(
    `insert into workers (owner_id, user_id, name, status) values ($1, $2, 'Worker', 'active') returning id`,
    [ownerId, userId],
  );
  for (const [section, view, edit] of sections) {
    await db.query(
      `insert into worker_permissions (owner_id, worker_id, section, can_view, can_edit)
       values ($1, $2, $3, $4, $5)`,
      [ownerId, id, section, view, edit],
    );
  }
  return id;
}
async function addContact(name: string) {
  const { id } = await one<{ id: string }>(
    `insert into contacts (user_id, company_name) values ($1, $2) returning id`,
    [owner, name],
  );
  return id;
}
async function addDeal(title: string, contactId: string | null = null) {
  const { id: stage } = await one<{ id: string }>(
    `select id from pipeline_stages where user_id = $1 and not is_won and not is_lost
     order by position limit 1`,
    [owner],
  );
  const deal = await as(owner, () =>
    one<{ id: string }>(
      `insert into deals (user_id, stage_id, title, contact_id) values ($1, $2, $3, $4) returning id`,
      [owner, stage, title, contactId],
    ),
  );
  return deal.id;
}
function writeEntry(uid: string, dealId: string, content: string, extra = "") {
  return as(uid, () =>
    one<EntryRow>(
      `insert into contact_activities (user_id, deal_id, type, content${extra ? ", occurred_at" : ""})
       values ($1, $2, 'note', $3${extra ? ", $4" : ""}) returning *`,
      extra ? [owner, dealId, content, extra] : [owner, dealId, content],
    ),
  );
}
function seen(uid: string, entryId: string) {
  return as(uid, () => rows(`select id from contact_activities where id = $1`, [entryId]));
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
  stranger = await createAuthUser();
  viewer = await createAuthUser();
  editor = await createAuthUser();
  caller = await createAuthUser();
  seer = await createAuthUser();
  await addWorker(owner, viewer, [["pipeline", true, false]]);
  await addWorker(owner, editor, [["pipeline", true, true]]);
  await addWorker(owner, caller, [["contacts", true, true]]);
  await addWorker(owner, seer, [
    ["pipeline", true, false],
    ["contacts", true, true],
  ]);
});

afterAll(async () => {
  await db?.close();
});

describe("an entry of a deal", () => {
  it("goes without a contact, moves the deal's last activity and logs the company's activity", async () => {
    const deal = await addDeal("Web");
    await db.query(`update deals set last_activity_at = now() - interval '3 days' where id = $1`, [
      deal,
    ]);
    const entry = await writeEntry(owner, deal, "Klient chce slevu");
    expect(entry.contact_id).toBeNull();
    expect(entry.actor_id).toBe(owner);
    expect(entry.edited_at).toBeNull();
    const { recent } = await one<{ recent: boolean }>(
      `select last_activity_at > now() - interval '1 minute' as recent from deals where id = $1`,
      [deal],
    );
    expect(recent).toBe(true);
    const logged = await rows<{ verb: string; object_kind: string; summary: { type: string } }>(
      `select verb, object_kind, summary from activity_log where object_id = $1 and verb like 'logged_%'`,
      [deal],
    );
    expect(logged).toEqual([
      { verb: "logged_note", object_kind: "deal", summary: { title: "Web" } },
    ]);
  });

  it("is seen by who sees the deal and by nobody else", async () => {
    const deal = await addDeal("Logo");
    const entry = await writeEntry(owner, deal, "Schůzka proběhla");
    expect(await seen(viewer, entry.id)).toHaveLength(1);
    expect(await seen(editor, entry.id)).toHaveLength(1);
    // Contacts of the space do not open the deal's own history.
    expect(await seen(caller, entry.id)).toHaveLength(0);
    expect(await seen(stranger, entry.id)).toHaveLength(0);
  });

  it("is written by who may update the deal", async () => {
    const deal = await addDeal("E-shop");
    const byEditor = await writeEntry(editor, deal, "Zavolal jsem");
    expect(byEditor.actor_id).toBe(editor);
    await expect(writeEntry(viewer, deal, "Nesmím")).rejects.toThrow(/row-level security/);
    await expect(writeEntry(caller, deal, "Nesmím")).rejects.toThrow(/row-level security/);
    await expect(writeEntry(stranger, deal, "Nesmím")).rejects.toThrow();
  });

  it("is not written, changed or deleted through a contact by who may not update the deal (K33)", async () => {
    const anna = await addContact("Anna");
    const deal = await addDeal("Přes kontakt", anna);
    const withContact = (uid: string, content: string) =>
      as(uid, () =>
        one<EntryRow>(
          `insert into contact_activities (user_id, contact_id, deal_id, type, content)
           values ($1, $2, $3, 'call', $4) returning *`,
          [owner, anna, deal, content],
        ),
      );
    await expect(withContact(seer, "Nesmím")).rejects.toThrow(/row-level security/);
    const byOwner = await withContact(owner, "Od majitele");
    expect(await seen(seer, byOwner.id)).toHaveLength(1);
    const changed = await as(seer, () =>
      rows(`update contact_activities set type = 'note' where id = $1 returning id`, [byOwner.id]),
    );
    expect(changed).toHaveLength(0);
    const removed = await as(seer, () =>
      rows(`delete from contact_activities where id = $1 returning id`, [byOwner.id]),
    );
    expect(removed).toHaveLength(0);
    // What the contacts' rights always allowed stays: an activity of the contact alone.
    const own = await as(seer, () =>
      one<EntryRow>(
        `insert into contact_activities (user_id, contact_id, type, content)
         values ($1, $2, 'call', 'Jen kontakt') returning *`,
        [owner, anna],
      ),
    );
    expect(own.deal_id).toBeNull();
  });

  it("is changed and deleted only by its author or the owner, stamping when it was edited", async () => {
    const deal = await addDeal("Katalog");
    const byOwner = await writeEntry(owner, deal, "Od majitele");
    const byEditor = await writeEntry(editor, deal, "Od pracovníka");

    // Another person's entry: nothing changes.
    const touched = await as(editor, () =>
      rows(`update contact_activities set content = 'Přepsáno' where id = $1 returning id`, [
        byOwner.id,
      ]),
    );
    expect(touched).toHaveLength(0);
    const deleted = await as(viewer, () =>
      rows(`delete from contact_activities where id = $1 returning id`, [byEditor.id]),
    );
    expect(deleted).toHaveLength(0);

    // The author edits: "upraveno" with the time; the author stays.
    const edited = await as(editor, () =>
      one<EntryRow>(
        `update contact_activities set content = 'Opraveno', actor_id = $2 where id = $1 returning *`,
        [byEditor.id, owner],
      ),
    );
    expect(edited.content).toBe("Opraveno");
    expect(edited.edited_at).not.toBeNull();
    expect(edited.actor_id).toBe(editor);

    // The owner may change and delete the worker's entry.
    const byOwnerEdit = await as(owner, () =>
      rows(`update contact_activities set content = 'Doplněno' where id = $1 returning id`, [
        byEditor.id,
      ]),
    );
    expect(byOwnerEdit).toHaveLength(1);
    const gone = await as(owner, () =>
      rows(`delete from contact_activities where id = $1 returning id`, [byEditor.id]),
    );
    expect(gone).toHaveLength(1);
  });

  it("refuses an empty entry, a moment in the future, another deal and a file of another folder", async () => {
    const deal = await addDeal("Fotky");
    const other = await addDeal("Video");
    await expect(writeEntry(owner, deal, "  ")).rejects.toThrow(/deal_entry_empty/);
    await expect(
      writeEntry(owner, deal, "Zítra", new Date(Date.now() + 86_400_000).toISOString()),
    ).rejects.toThrow(/occurred_in_future/);
    const earlier = await writeEntry(
      owner,
      deal,
      "Stalo se jindy",
      new Date(Date.now() - 86_400_000).toISOString(),
    );
    await expect(
      as(owner, () =>
        db.query(`update contact_activities set deal_id = $2 where id = $1`, [earlier.id, other]),
      ),
    ).rejects.toThrow(/deal_entry_moved/);
    const file = (where: string) =>
      JSON.stringify([{ path: where, name: "a.pdf", size: 10, type: "application/pdf" }]);
    await expect(
      as(owner, () =>
        db.query(
          `insert into contact_activities (user_id, deal_id, type, content, attachments)
           values ($1, $2, 'note', 'Soubor', $3::jsonb)`,
          [owner, deal, file(`${owner}/${other}/x/a.pdf`)],
        ),
      ),
    ).rejects.toThrow(/deal_entry_attachments_invalid/);
    const withFile = await as(owner, () =>
      one<{ attachments: unknown[] }>(
        `insert into contact_activities (user_id, deal_id, type, content, attachments)
         values ($1, $2, 'note', '', $3::jsonb) returning attachments`,
        [owner, deal, file(`${owner}/${deal}/x/a.pdf`)],
      ),
    );
    expect(withFile.attachments).toHaveLength(1);
  });

  it("tells a mentioned colleague in the bell, once, never the writer", async () => {
    const deal = await addDeal("Mention");
    const entry = await writeEntry(owner, deal, `Ozvi se jim <@${editor}> a <@${owner}>`);
    const notes = await rows<{ user_id: string; kind: string; deal_id: string; actor_id: string }>(
      `select user_id, kind, deal_id, actor_id from account_notifications where deal_id = $1`,
      [deal],
    );
    expect(notes).toEqual([
      { user_id: editor, kind: "deal_mention", deal_id: deal, actor_id: owner },
    ]);
    // An edit that keeps the mention says nothing again; a stranger is never told.
    await as(owner, () =>
      db.query(`update contact_activities set content = $2 where id = $1`, [
        entry.id,
        `Ozvi se jim <@${editor}> <@${stranger}> díky`,
      ]),
    );
    expect(
      await rows(`select 1 from account_notifications where deal_id = $1`, [deal]),
    ).toHaveLength(1);
    const labels = await as(editor, async () => {
      const ids = await rows<{ id: string }>(
        `select id from account_notifications where deal_id = $1`,
        [deal],
      );
      return rows<{ deal_title: string | null }>(
        `select deal_title from deal_notification_labels($1::uuid[])`,
        [ids.map((row) => row.id)],
      );
    });
    expect(labels).toEqual([{ deal_title: "Mention" }]);
  });

  it("shows in the history of the deal's contacts and goes with the deal deleted for good", async () => {
    const anna = await addContact("Anna");
    const deal = await addDeal("Kontakt", anna);
    const entry = await writeEntry(owner, deal, "Volal jsem Anně");
    const history = await as(owner, () =>
      rows<{ id: string }>(`select id from contact_history($1)`, [anna]),
    );
    expect(history.map((row) => row.id)).toContain(entry.id);
    // The contacts-only worker gets the contact's history without the deal's entries.
    const theirs = await as(caller, () =>
      rows<{ id: string }>(`select id from contact_history($1)`, [anna]),
    );
    expect(theirs.map((row) => row.id)).not.toContain(entry.id);

    await db.query(`delete from deals where id = $1`, [deal]);
    expect(await rows(`select 1 from contact_activities where id = $1`, [entry.id])).toHaveLength(
      0,
    );
  });

  it("finds the deal by the text of its entries", async () => {
    const deal = await addDeal("Hledání");
    await writeEntry(owner, deal, "Chtějí slevu na zimní pneumatiky");
    const found = await as(owner, () =>
      rows<{ id: string }>(`select id from search_matches('deal', 'zimni pneu', '{}', null, 6)`),
    );
    expect(found.map((row) => row.id)).toContain(deal);
  });

  it("lets only who may write into the deal upload a file to its folder, and who sees it read it", async () => {
    const deal = await addDeal("Soubory");
    const name = `${owner}/${deal}/${crypto.randomUUID()}/nabidka.pdf`;
    await as(editor, () =>
      db.query(`insert into storage.objects (bucket_id, name) values ('deal-entry-files', $1)`, [
        name,
      ]),
    );
    await expect(
      as(viewer, () =>
        db.query(`insert into storage.objects (bucket_id, name) values ('deal-entry-files', $1)`, [
          `${owner}/${deal}/${crypto.randomUUID()}/x.pdf`,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
    // A folder of another space than the deal's is no deal's folder.
    await expect(
      as(owner, () =>
        db.query(`insert into storage.objects (bucket_id, name) values ('deal-entry-files', $1)`, [
          `${stranger}/${deal}/${crypto.randomUUID()}/x.pdf`,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
    expect(
      await as(viewer, () => rows(`select 1 from storage.objects where name = $1`, [name])),
    ).toHaveLength(1);
    expect(
      await as(caller, () => rows(`select 1 from storage.objects where name = $1`, [name])),
    ).toHaveLength(0);
  });
});

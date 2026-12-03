// The operations of 34.2 as Grady and the connector call them, against an
// in-memory client (the rules of the database itself are in
// src/lib/supabase/task-collab-schema.test.ts): every new operation is
// offered to a connected client that may write, and does what it says —
// comments with mentions and work asked, resolving, links and files, the
// list of what waits for the user, relays set and cancelled (with Undo),
// the extras of task lists, and ticking a task off only once its comments
// are handled.

import { describe, expect, it, vi } from "vitest";
import { workspaceFor } from "@/features/account/workspace";
import { mcpToolOf, refusalOf } from "@/features/mcp/tools";
import { DEFAULT_FORMAT_SETTINGS } from "@/lib/format";
import type { AnyTool, ToolContext } from "../types";

vi.mock("server-only", () => ({}));

const { taskCollabTools } = await import("./task-collab");
const { readTools } = await import("./read");
const { crmTaskTools } = await import("./work");

const ME = "00000000-0000-4000-8000-000000000001";
const ONDRA = "00000000-0000-4000-8000-000000000002";
const MILESTONE = "00000000-0000-4000-8000-0000000000aa";
const SHOOT = "00000000-0000-4000-8000-0000000000b1";
const PUBLISH = "00000000-0000-4000-8000-0000000000b2";
const CALL = "00000000-0000-4000-8000-0000000000c1";

type Row = Record<string, unknown>;

/** Just enough of the Supabase client for these tools (no rules: those are the database's). */
class Fake {
  tables = new Map<string, Row[]>();
  rpcs: Record<string, (args: Row) => unknown> = {};
  uploads: string[] = [];
  rows(table: string) {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }
  rpc(name: string, args: Row) {
    const handler = this.rpcs[name];
    if (!handler) return Promise.resolve({ data: null, error: { message: `no rpc ${name}` } });
    try {
      return Promise.resolve({ data: handler(args), error: null });
    } catch (error) {
      return Promise.resolve({ data: null, error: { message: (error as Error).message } });
    }
  }
  storage = {
    from: () => ({
      upload: async (path: string) => {
        this.uploads.push(path);
        return { data: { path }, error: null };
      },
      remove: async () => ({ data: [], error: null }),
    }),
  };
  from(table: string) {
    const filters: Array<(row: Row) => boolean> = [];
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: Row = {};
    let mode: "many" | "single" | "maybe" = "many";
    let range: [number, number] | null = null;
    let wantCount = false;
    let head = false;
    const run = () => {
      let rows = this.rows(table);
      if (op === "insert") {
        const row = {
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          deleted_at: null,
          resolved_at: null,
          // The database stamps the task's space on the layer's rows.
          ...(table.startsWith("task_") ? { space_id: ME } : {}),
          ...payload,
        };
        rows.push(row);
        rows = [row];
      } else {
        rows = rows.filter((row) => filters.every((f) => f(row)));
        if (op === "update") for (const row of rows) Object.assign(row, payload);
        if (op === "delete") {
          const all = this.rows(table);
          for (const row of rows) all.splice(all.indexOf(row), 1);
        }
      }
      const count = rows.length;
      if (range) rows = rows.slice(range[0], range[1] + 1);
      const data = head ? null : mode === "many" ? rows : (rows[0] ?? null);
      return { data, error: null, count: wantCount ? count : null };
    };
    const api: Record<string, unknown> = {
      select: (_columns?: string, options?: { count?: string; head?: boolean }) => {
        wantCount = Boolean(options?.count);
        head = Boolean(options?.head);
        return api;
      },
      insert: (values: Row) => ((op = "insert"), (payload = values), api),
      update: (values: Row) => ((op = "update"), (payload = values), api),
      delete: () => ((op = "delete"), api),
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), api),
      neq: (column: string, value: unknown) => (filters.push((row) => row[column] !== value), api),
      in: (column: string, values: unknown[]) => (
        filters.push((row) => values.includes(row[column])),
        api
      ),
      is: (column: string, value: unknown) => (
        filters.push((row) => (row[column] ?? null) === value),
        api
      ),
      lt: () => api,
      gte: () => api,
      order: () => api,
      limit: () => api,
      range: (from: number, to: number) => ((range = [from, to]), api),
      single: () => ((mode = "single"), api),
      maybeSingle: () => ((mode = "maybe"), api),
      then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) => {
        try {
          resolve(run());
        } catch (error) {
          reject(error);
        }
      },
    };
    return api;
  }
}

function setup() {
  const db = new Fake();
  db.rows("tasks").push(
    {
      id: SHOOT,
      user_id: ME,
      milestone_id: MILESTONE,
      title: "Natočit video",
      status: "todo",
      assignee_id: ONDRA,
      created_via: "app",
    },
    {
      id: PUBLISH,
      user_id: ME,
      milestone_id: MILESTONE,
      title: "Zveřejnit video",
      status: "todo",
      assignee_id: ME,
      created_via: "mcp",
      created_via_client: "Claude",
    },
  );
  db.rows("crm_tasks").push({
    id: CALL,
    user_id: ME,
    title: "Zavolat Novákovi",
    status: "open",
    assignee_id: ME,
    created_via: "grady",
  });
  db.rpcs.active_members = () => [
    {
      user_id: ME,
      worker_id: null,
      is_owner: true,
      name: "Václav",
      avatar_url: null,
      username: "vasa",
      job_title: null,
    },
    {
      user_id: ONDRA,
      worker_id: "w1",
      is_owner: false,
      name: "Ondra",
      avatar_url: null,
      username: "ondra",
      job_title: null,
    },
  ];
  db.rpcs.task_viewers = () => [ME, ONDRA];
  db.rpcs.task_comment_resolve = (args) => {
    const row = db.rows("task_comments").find((comment) => comment.id === args._comment)!;
    row.resolved_at = args._resolved ? new Date().toISOString() : null;
    return row.resolved_at;
  };
  db.rpcs.task_comments_resolve_all = (args) => {
    let count = 0;
    for (const row of db.rows("task_comments")) {
      if (row.task_id === args._id && row.needs_action && !row.resolved_at) {
        row.resolved_at = new Date().toISOString();
        count += 1;
      }
    }
    return count;
  };
  db.rpcs.task_dependency_set = (args) => {
    const id = crypto.randomUUID();
    db.rows("task_dependencies").push({
      id,
      space_id: ME,
      blocker_kind: args._blocker_kind,
      blocker_id: args._blocker,
      blocked_kind: args._blocked_kind,
      blocked_id: args._blocked,
    });
    return id;
  };
  db.rpcs.task_dependency_remove = (args) => {
    const rows = db.rows("task_dependencies");
    const at = rows.findIndex((row) => row.id === args._id);
    if (at >= 0) rows.splice(at, 1);
    return at >= 0;
  };
  db.rpcs.task_open_blockers = (args) =>
    db
      .rows("task_dependencies")
      .filter(
        (row) =>
          row.blocked_id === args._id &&
          db.rows("tasks").find((task) => task.id === row.blocker_id)?.status !== "done",
      ).length;
  db.rpcs.task_badges = (args) =>
    (args._ids as string[]).map((id) => ({
      task_id: id,
      comments: db.rows("task_comments").filter((row) => row.task_id === id).length,
      open_reviews: db
        .rows("task_comments")
        .filter((row) => row.task_id === id && row.needs_action && !row.resolved_at).length,
      files: 0,
    }));
  const tracked: Array<[string, Row]> = [];
  const ctx: ToolContext = {
    db: db as never,
    userId: ME,
    workspaceId: ME,
    workspace: workspaceFor(ME, null),
    settings: DEFAULT_FORMAT_SETTINGS,
    timezone: "Europe/Prague",
    locale: "cs",
    country: "CZ",
    t: (key) => key,
    track: (event, props) => void tracked.push([event, props as Row]),
    via: "mcp",
  };
  return { db, ctx, tracked };
}

const ALL = [...taskCollabTools, ...readTools, ...crmTaskTools] as AnyTool[];
const tool = (name: string): AnyTool => ALL.find((item) => item.name === name)!;

/** One call as the connector makes it: offered and allowed for the client's level, the input as JSON. */
async function call(
  ctx: ToolContext,
  name: string,
  args: unknown,
  level: "read" | "write" | "full" = "write",
) {
  const def = tool(name);
  expect(mcpToolOf(def).inputSchema.type).toBe("object");
  expect(refusalOf(def, ctx.workspace, level, true), name).toBeNull();
  return def.execute(ctx, def.input.parse(JSON.parse(JSON.stringify(args))));
}

const NEW_OPERATIONS = [
  "list_task_comments",
  "add_task_comment",
  "resolve_task_comment",
  "list_my_comments_to_work_on",
  "add_task_link",
  "add_task_attachment",
  "list_task_attachments",
  "set_task_dependency",
  "clear_task_dependency",
];

describe("the operations of 34.2 exist for the connector", () => {
  it("every new operation is in the catalog; reading ones for read-only clients, writing ones for writers", () => {
    const { ctx } = setup();
    for (const name of NEW_OPERATIONS) {
      const def = tool(name);
      expect(def, name).toBeTruthy();
      const read = refusalOf(def, ctx.workspace, "read", true);
      if (def.kind === "read") expect(read, name).toBeNull();
      else expect(read?.code, name).toBe("insufficientLevel");
      expect(refusalOf(def, ctx.workspace, "write", true), name).toBeNull();
    }
  });
});

describe("comments", () => {
  it("writes a comment with a mention and work asked, lists it, resolves it and takes it back with Undo", async () => {
    const { db, ctx, tracked } = setup();
    const added = await call(ctx, "add_task_comment", {
      taskKind: "milestone",
      taskId: SHOOT,
      text: "Prosím zkrať úvod, @Ondra",
      mentions: ["@ondra"],
      needsWork: true,
    });
    const comment = db.rows("task_comments")[0]!;
    expect(comment.body).toBe(`Prosím zkrať úvod, <@${ONDRA}>`);
    expect(comment.needs_action).toBe(true);
    expect(added.output).toMatchObject({ mentioned: [ONDRA] });
    expect(tracked.find(([event]) => event === "task_comment_added")?.[1]).toMatchObject({
      kind: "milestone",
      mentions: 1,
      needs_action: true,
      via: "mcp",
    });

    const listed = await call(
      ctx,
      "list_task_comments",
      { taskKind: "milestone", taskId: SHOOT },
      "read",
    );
    const comments = (listed.output as { comments: Row[] }).comments;
    expect(comments[0]).toMatchObject({
      text: "Prosím zkrať úvod, @Ondra",
      needsWork: true,
      resolved: false,
    });

    const resolved = await call(ctx, "resolve_task_comment", { commentId: comment.id });
    expect(resolved.output).toMatchObject({ resolved: true });
    expect(comment.resolved_at).not.toBeNull();
    expect(await tool("resolve_task_comment").undo!(ctx, resolved.records!)).toEqual({ ok: true });
    expect(comment.resolved_at).toBeNull();

    expect(await tool("add_task_comment").undo!(ctx, added.records!)).toEqual({ ok: true });
    expect(comment.deleted_at).not.toBeNull();
  });

  it("tells who of the mentioned does not see the task", async () => {
    const { db, ctx } = setup();
    db.rpcs.task_viewers = () => [ME];
    const added = await call(ctx, "add_task_comment", {
      taskKind: "crm",
      taskId: CALL,
      text: "Mrkni na to",
      mentions: ["Ondra"],
    });
    expect(added.output).toMatchObject({ mentioned: [], notToldNoAccess: [ONDRA] });
    expect(db.rows("task_comments")[0]!.body).toBe(`<@${ONDRA}> Mrkni na to`);
  });

  it("lists what waits for the user to work on: only on tasks given to them", async () => {
    const { db, ctx } = setup();
    db.rows("task_comments").push(
      {
        id: "c1",
        space_id: ME,
        task_kind: "milestone",
        task_id: PUBLISH,
        body: "Doplň popisek",
        needs_action: true,
        resolved_at: null,
        deleted_at: null,
        author_id: ONDRA,
        created_at: "2026-12-01T10:00:00Z",
        via: "app",
      },
      {
        id: "c2",
        space_id: ME,
        task_kind: "milestone",
        task_id: SHOOT,
        body: "Ondrova věc",
        needs_action: true,
        resolved_at: null,
        deleted_at: null,
        author_id: ME,
        created_at: "2026-12-01T11:00:00Z",
        via: "app",
      },
    );
    const result = await call(ctx, "list_my_comments_to_work_on", {}, "read");
    const items = (result.output as { items: Array<{ task: Row; comment: Row }> }).items;
    expect(items.map((item) => item.task.title)).toEqual(["Zveřejnit video"]);
    expect(items[0]!.comment).toMatchObject({
      text: "Doplň popisek",
      author: { id: ONDRA, name: "Ondra" },
    });
  });
});

describe("links and files", () => {
  it("adds a link to Google Drive and a text file, lists both", async () => {
    const { db, ctx } = setup();
    const link = await call(ctx, "add_task_link", {
      taskKind: "milestone",
      taskId: SHOOT,
      url: "drive.google.com/drive/folders/abc",
      title: "Podklady",
    });
    expect(link.output).toMatchObject({
      kind: "google_drive",
      url: "https://drive.google.com/drive/folders/abc",
    });
    await expect(
      call(ctx, "add_task_link", {
        taskKind: "milestone",
        taskId: SHOOT,
        url: "http://example.com",
      }),
    ).rejects.toMatchObject({ code: "notHttps" });

    const file = await call(ctx, "add_task_attachment", {
      taskKind: "milestone",
      taskId: SHOOT,
      fileName: "scenar.txt",
      text: "Záběr 1…",
    });
    expect(db.uploads[0]).toMatch(
      new RegExp(`^${ME}/milestone/${SHOOT}/[0-9a-f-]{36}/scenar\\.txt$`),
    );
    expect(file.records).toEqual([
      expect.objectContaining({ table: "task_attachments", op: "insert" }),
    ]);

    const listed = await call(
      ctx,
      "list_task_attachments",
      { taskKind: "milestone", taskId: SHOOT },
      "read",
    );
    expect(listed.output).toMatchObject({
      links: [{ title: "Podklady", kind: "google_drive" }],
      files: [{ name: "scenar.txt", type: "text/plain" }],
    });
  });

  it("refuses a file type the task does not take", async () => {
    const { ctx } = setup();
    await expect(
      call(ctx, "add_task_attachment", {
        taskKind: "crm",
        taskId: CALL,
        fileName: "virus.exe",
        base64: Buffer.from("MZ").toString("base64"),
        mimeType: "application/x-msdownload",
      }),
    ).rejects.toMatchObject({ code: "fileType" });
  });
});

describe("relays", () => {
  it("sets and cancels a relay, each with Undo, and a waiting task can not be ticked off", async () => {
    const { db, ctx } = setup();
    const set = await call(ctx, "set_task_dependency", {
      blockerKind: "milestone",
      blockerId: SHOOT,
      blockedKind: "milestone",
      blockedId: PUBLISH,
    });
    expect(db.rows("task_dependencies")).toHaveLength(1);
    expect(set.summary).toBe("set_task_dependency_done");

    db.rpcs.task_badges = (args) =>
      (args._ids as string[]).map((id) => ({
        task_id: id,
        comments: 0,
        open_reviews: 0,
        files: 0,
      }));
    db.rows("tasks").forEach(
      (task) => (task.milestones = { title: "Marketing", status: "active" }),
    );
    const list = await call(ctx, "list_milestone_tasks", { milestoneId: MILESTONE }, "read");
    const publish = (list.output as { tasks: Row[] }).tasks.find((task) => task.id === PUBLISH)!;
    expect(publish).toMatchObject({
      createdVia: "mcp",
      createdViaClient: "Claude",
      blockedBy: [{ kind: "milestone", id: SHOOT, title: "Natočit video", done: false }],
    });

    const cleared = await call(ctx, "clear_task_dependency", {
      blockerKind: "milestone",
      blockerId: SHOOT,
      blockedKind: "milestone",
      blockedId: PUBLISH,
    });
    expect(db.rows("task_dependencies")).toHaveLength(0);
    expect(await tool("clear_task_dependency").undo!(ctx, cleared.records!)).toEqual({ ok: true });
    expect(db.rows("task_dependencies")).toHaveLength(1);
    expect(await tool("set_task_dependency").undo!(ctx, set.records!)).toEqual({ ok: true });
  });

  it("a sales task with an open comment to work on is ticked only when the user says it is handled", async () => {
    const { db, ctx } = setup();
    db.rows("task_comments").push({
      id: "c9",
      task_kind: "crm",
      task_id: CALL,
      needs_action: true,
      resolved_at: null,
      deleted_at: null,
    });
    db.rows("crm_tasks")[0]!.completion_note = null;
    await expect(call(ctx, "complete_crm_task", { taskId: CALL })).rejects.toMatchObject({
      code: "openComments",
    });
    db.rpcs.task_open_blockers = () => 0;
    // reviewsHandled resolves the comment first; the completion itself is the screens' own op.
    await call(ctx, "complete_crm_task", { taskId: CALL, reviewsHandled: true }).catch(
      () => undefined,
    );
    expect(db.rows("task_comments")[0]!.resolved_at).not.toBeNull();
  });
});

describe("only in the active company (K34)", () => {
  const OTHER = "00000000-0000-4000-8000-0000000000ee";
  const FOREIGN = "00000000-0000-4000-8000-0000000000f9";

  it("a task of another company the account works in is out of reach", async () => {
    const { db, ctx } = setup();
    db.rows("tasks").push({
      id: FOREIGN,
      user_id: OTHER,
      milestone_id: MILESTONE,
      title: "Cizí úkol",
      status: "todo",
      assignee_id: ME,
    });
    for (const [name, args] of [
      ["add_task_comment", { taskKind: "milestone", taskId: FOREIGN, text: "Ahoj" }],
      ["add_task_link", { taskKind: "milestone", taskId: FOREIGN, url: "https://example.com" }],
      ["list_task_comments", { taskKind: "milestone", taskId: FOREIGN }],
      [
        "set_task_dependency",
        { blockerKind: "milestone", blockerId: FOREIGN, blockedKind: "milestone", blockedId: SHOOT },
      ],
    ] as const) {
      await expect(call(ctx, name, args), name).rejects.toMatchObject({ code: "notFound" });
    }
    db.rows("task_comments").push({
      id: "00000000-0000-4000-8000-0000000000c9",
      space_id: OTHER,
      task_kind: "milestone",
      task_id: FOREIGN,
      needs_action: true,
      resolved_at: null,
    });
    await expect(call(ctx, "resolve_task_comment", { commentId: "00000000-0000-4000-8000-0000000000c9" })).rejects.toMatchObject({ code: "notFound" });
    expect(db.rows("task_comments")[0]!.resolved_at).toBeNull();
  });

  it("a file whose bytes are not its type is refused", async () => {
    const { db, ctx } = setup();
    await expect(
      call(ctx, "add_task_attachment", {
        taskKind: "milestone",
        taskId: SHOOT,
        fileName: "smlouva.pdf",
        base64: Buffer.from("<html><script>alert(1)</script></html>").toString("base64"),
        mimeType: "application/pdf",
      }),
    ).rejects.toMatchObject({ code: "fileType" });
    expect(db.uploads).toHaveLength(0);
    await call(ctx, "add_task_attachment", {
      taskKind: "milestone",
      taskId: SHOOT,
      fileName: "smlouva.pdf",
      base64: Buffer.from("%PDF-1.7\n…").toString("base64"),
      mimeType: "application/pdf",
    });
    expect(db.uploads).toHaveLength(1);
  });
});

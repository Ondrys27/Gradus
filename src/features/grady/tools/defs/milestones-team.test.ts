// The operations of 34.1 as Grady and the connector call them, against an
// in-memory client (the rules of the database itself are in
// src/lib/supabase/milestone-team-schema.test.ts): add_tasks takes a
// description, due date and assignee (@name, e-mail, "me") per task and a
// whole tree by ref in one call, subtasks inherit their parent's assignee;
// assign_tasks and list_assigned_tasks; create_note goes into a folder by
// its name.

import { describe, expect, it, vi } from "vitest";
import { workspaceFor } from "@/features/account/workspace";
import { DEFAULT_FORMAT_SETTINGS } from "@/lib/format";
import type { AnyTool, ToolContext } from "../types";

vi.mock("server-only", () => ({}));
vi.mock("@/features/notes/ops", async (original) => {
  const actual = await original<typeof import("@/features/notes/ops")>();
  return {
    ...actual,
    writeNote: vi.fn(async (env: { db: Fake }, args: { id: string; userId: string; draft: { place?: { spaceId: string; folderId: string | null } } }) => {
      env.db.rows("notes").push({
        id: args.id,
        user_id: args.userId,
        space_id: args.draft.place?.spaceId,
        folder_id: args.draft.place?.folderId ?? null,
      });
    }),
  };
});

const { milestoneTools } = await import("./milestones");
const { noteTools } = await import("./notes");
const { toolAllowed } = await import("../access");

const ME = "00000000-0000-4000-8000-000000000001";
const ONDRA = "00000000-0000-4000-8000-000000000002";
const YVETT = "00000000-0000-4000-8000-000000000003";
const MILESTONE = "00000000-0000-4000-8000-0000000000aa";
const FOLDER = "00000000-0000-4000-8000-0000000000f1";

type Row = Record<string, unknown>;

/** Just enough of the Supabase client for these tools. */
class Fake {
  tables = new Map<string, Row[]>();
  rpcs: Record<string, (args: Row) => unknown> = {};
  rows(table: string) {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }
  rpc(name: string, args: Row) {
    const handler = this.rpcs[name];
    if (!handler) return Promise.resolve({ data: null, error: { message: `no rpc ${name}` } });
    return Promise.resolve({ data: handler(args), error: null });
  }
  from(table: string) {
    const filters: Array<(row: Row) => boolean> = [];
    let op: "select" | "insert" | "update" = "select";
    let payload: Row = {};
    let mode: "many" | "single" | "maybe" = "many";
    let range: [number, number] | null = null;
    let wantCount = false;
    const run = () => {
      let rows = this.rows(table);
      if (op === "insert") {
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...payload };
        rows.push(row);
        rows = [row];
      } else {
        rows = rows.filter((row) => filters.every((f) => f(row)));
        if (op === "update") for (const row of rows) Object.assign(row, payload);
      }
      const count = rows.length;
      if (range) rows = rows.slice(range[0], range[1] + 1);
      const data = mode === "many" ? rows : (rows[0] ?? null);
      return { data, error: null, count: wantCount ? count : null };
    };
    const api: Record<string, unknown> = {
      select: (_columns?: string, options?: { count?: string }) => {
        wantCount = Boolean(options?.count);
        return api;
      },
      insert: (values: Row) => ((op = "insert"), (payload = values), api),
      update: (values: Row) => ((op = "update"), (payload = values), api),
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), api),
      neq: (column: string, value: unknown) => (filters.push((row) => row[column] !== value), api),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), api),
      is: () => api,
      lt: () => api,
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
  db.rows("milestones").push({ id: MILESTONE, user_id: ME, title: "Týden 50" });
  db.rpcs.active_members = () => [
    { user_id: ME, worker_id: null, is_owner: true, name: "Václav", avatar_url: null, username: "vasa", job_title: null },
    { user_id: ONDRA, worker_id: "w1", is_owner: false, name: "Ondřej Otava", avatar_url: null, username: "ondra", job_title: null },
    { user_id: YVETT, worker_id: "w2", is_owner: false, name: "Yvett", avatar_url: null, username: null, job_title: null },
  ];
  db.rpcs.space_member_by_email = (args) => (args._email === "yvett@example.com" ? YVETT : null);
  db.rpcs.reward_set_price = () => null;
  db.rpcs.note_folder_writable = () => true;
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
  };
  return { db, ctx, tracked };
}

const tool = (name: string): AnyTool =>
  [...milestoneTools, ...noteTools].find((item) => item.name === name)! as AnyTool;

describe("add_tasks with everything per task (34.1)", () => {
  it("takes description, due date and assignee, and a whole tree by ref in one call", async () => {
    const { db, ctx } = setup();
    const input = tool("add_tasks").input.parse({
      milestoneId: MILESTONE,
      tasks: [
        { title: "Natočit video", ref: "video", description: "Ve 4K, 30 s", assignee: "@ondra", dueDate: "2026-12-10" },
        { title: "Světla", parentRef: "video" },
        { title: "Zveřejnit", assignee: "yvett@example.com", subtasks: [{ title: "Popisek", assignee: "mně" }] },
      ],
    });
    const result = await tool("add_tasks").execute(ctx, input);
    const tasks = db.rows("tasks");
    const byTitle = (title: string) => tasks.find((task) => task.title === title)!;
    expect(tasks).toHaveLength(4);
    expect(byTitle("Natočit video")).toMatchObject({
      description: "Ve 4K, 30 s",
      due_date: "2026-12-10",
      assignee_id: ONDRA,
      parent_task_id: null,
    });
    // Under its ref, and the subtask works for whoever works on its parent.
    expect(byTitle("Světla")).toMatchObject({ parent_task_id: byTitle("Natočit video").id, assignee_id: ONDRA });
    expect(byTitle("Zveřejnit").assignee_id).toBe(YVETT);
    expect(byTitle("Popisek")).toMatchObject({ parent_task_id: byTitle("Zveřejnit").id, assignee_id: ME });
    expect((result.output as { taskIds: string[] }).taskIds).toHaveLength(4);
  });

  it("refuses a person who is not in the company before writing anything", async () => {
    const { db, ctx } = setup();
    const input = tool("add_tasks").input.parse({
      milestoneId: MILESTONE,
      tasks: [{ title: "A" }, { title: "B", assignee: "@pepa" }],
    });
    await expect(tool("add_tasks").execute(ctx, input)).rejects.toMatchObject({ code: "assigneeNotFound" });
    expect(db.rows("tasks")).toHaveLength(0);
  });
});

describe("assign_tasks and list_assigned_tasks", () => {
  it("gives tasks to a person and lists them across milestones", async () => {
    const { db, ctx, tracked } = setup();
    const [t1, t2] = [crypto.randomUUID(), crypto.randomUUID()];
    db.rows("tasks").push(
      { id: t1, user_id: ME, milestone_id: MILESTONE, title: "A", status: "todo", assignee_id: null },
      { id: t2, user_id: ME, milestone_id: MILESTONE, title: "B", status: "todo", assignee_id: null },
    );
    db.rows("tasks").forEach((task) => (task.milestones = { title: "Týden 50", status: "active" }));
    const assign = tool("assign_tasks");
    const result = await assign.execute(ctx, assign.input.parse({ taskIds: [t1, t2], assignee: "Yvett" }));
    expect(db.rows("tasks").map((task) => task.assignee_id)).toEqual([YVETT, YVETT]);
    expect(result.records).toHaveLength(2);
    expect(tracked.find(([event]) => event === "task_assigned")?.[1]).toMatchObject({ count: 2, to: "other" });

    const list = tool("list_assigned_tasks");
    const listed = await list.execute(ctx, list.input.parse({ person: "@Yvett" }));
    expect((listed.output as { tasks: Row[] }).tasks.map((task) => [task.id, task.milestone])).toEqual([
      [t1, "Týden 50"],
      [t2, "Týden 50"],
    ]);
  });
});

describe("create_note into a folder (step 28.3 through the connector)", () => {
  it("finds the folder by its name and puts the note in it", async () => {
    const { db, ctx } = setup();
    db.rows("note_folders").push({ id: FOLDER, space_id: ME, name: "Marketing" });
    const create = tool("create_note");
    const result = await create.execute(ctx, create.input.parse({ title: "Plán kampaně", folder: "marketing" }));
    expect(db.rows("notes")[0]).toMatchObject({ folder_id: FOLDER, space_id: ME });
    expect(result.output).toMatchObject({ folderId: FOLDER, folder: "Marketing" });
  });

  it("refuses a folder that is not there", async () => {
    const { ctx } = setup();
    const create = tool("create_note");
    await expect(
      create.execute(ctx, create.input.parse({ title: "X", folder: "Neexistuje" })),
    ).rejects.toMatchObject({ code: "folderNotFound" });
  });
});

describe("a worker who only works on a task (34.1, K34)", () => {
  // Tasks of a milestone given to a worker without the Milestones right: the
  // Tasks section lets them tick the task and change its description and due
  // date, so Grady and the connector offer the same two tools, and nothing
  // that changes the milestone itself.
  const worker = workspaceFor(ONDRA, { id: "w1", ownerId: ME }, { tasks: ["view"] });

  it("gets set_task_status and update_task, not adding, assigning, moving or sharing", () => {
    expect(toolAllowed(worker, tool("set_task_status"))).toBe(true);
    expect(toolAllowed(worker, tool("update_task"))).toBe(true);
    for (const name of ["add_tasks", "assign_tasks", "move_task", "delete_task", "share_milestone", "create_milestone"]) {
      expect(toolAllowed(worker, tool(name)), name).toBe(false);
    }
  });

  it("gets neither in a read-only company", () => {
    const readOnly = workspaceFor(ONDRA, { id: "w1", ownerId: ME }, { tasks: ["view"] }, true);
    expect(toolAllowed(readOnly, tool("set_task_status"))).toBe(false);
  });
});

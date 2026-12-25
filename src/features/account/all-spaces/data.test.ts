import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { SPACE_HEADER } from "../space-cookie";
import { eachSpace, loadSpaceEvents, loadSpaceTasks, type SpaceRef } from "./data";

const ME = "11111111-1111-4111-8111-111111111111";
const COMPANY = "22222222-2222-4222-8222-222222222222";

type Call = { table: string; filters: [string, string, unknown][]; headers: Record<string, string> };

/** A query builder that records what each read asks for and answers with `rows[table]`. */
function fakeDb(rows: Record<string, unknown[]>) {
  const calls: Call[] = [];
  const db = {
    from(table: string) {
      const call: Call = { table, filters: [], headers: {} };
      calls.push(call);
      const builder = {
        select: () => builder,
        order: () => builder,
        limit: () => builder,
        or: (value: string) => (call.filters.push(["or", "", value]), builder),
        eq: (column: string, value: unknown) => (call.filters.push(["eq", column, value]), builder),
        neq: (column: string, value: unknown) => (call.filters.push(["neq", column, value]), builder),
        lt: (column: string, value: unknown) => (call.filters.push(["lt", column, value]), builder),
        setHeader: (name: string, value: string) => ((call.headers[name] = value), builder),
        then: (resolve: (value: { data: unknown[]; error: null }) => void) =>
          resolve({ data: rows[table] ?? [], error: null }),
      };
      return builder;
    },
  };
  return { db: db as unknown as SupabaseClient<Database>, calls };
}

const worker: SpaceRef = { spaceId: COMPANY, role: "worker", workerId: "w1" };
const own: SpaceRef = { spaceId: ME, role: "owner", workerId: null };

describe("the reads of All companies", () => {
  it("read each table of one company with that company as the space header, only the person's tasks", async () => {
    const { db, calls } = fakeDb({
      crm_tasks: [{ id: "c1", title: "Call", due_at: "2026-11-04T10:00:00Z", status: "open", created_at: "x", completed_at: null }],
      tasks: [{ id: "m1", title: "Plan", status: "todo", due_date: null, created_at: "x", completed_at: null, milestones: { title: "Launch", status: "active" } }],
      worker_tasks: [{ id: "o1", title: "From lead", status: "todo", due_date: null, created_at: "x", completed_at: null }],
    });
    const rows = await loadSpaceTasks(db, worker, ME);
    expect(calls.map((call) => call.table)).toEqual(["crm_tasks", "tasks", "worker_tasks"]);
    for (const call of calls) expect(call.headers[SPACE_HEADER]).toBe(COMPANY);
    expect(calls[0].filters).toContainEqual(["eq", "user_id", COMPANY]);
    expect(calls[0].filters).toContainEqual(["eq", "assignee_id", ME]);
    expect(calls[1].filters).toContainEqual(["eq", "user_id", COMPANY]);
    expect(calls[1].filters).toContainEqual(["eq", "assignee_id", ME]);
    expect(calls[2].filters).toContainEqual(["eq", "worker_id", "w1"]);
    expect(rows.map((row) => [row.space, row.item.kind, row.item.key])).toEqual([
      [COMPANY, "crm", `${COMPANY}:crm:c1`],
      [COMPANY, "milestone", `${COMPANY}:milestone:m1`],
      [COMPANY, "owner", `${COMPANY}:owner:o1`],
    ]);
    expect(rows[1].item.kind === "milestone" && rows[1].item.task.milestoneTitle).toBe("Launch");
  });

  it("asks for no tasks from the lead in the own company", async () => {
    const { db, calls } = fakeDb({});
    await loadSpaceTasks(db, own, ME);
    expect(calls.map((call) => call.table)).toEqual(["crm_tasks", "tasks"]);
  });

  it("reads events of the period in that company", async () => {
    const { db, calls } = fakeDb({ calendar_events: [{ id: "e1" }] });
    const rows = await loadSpaceEvents(db, worker, "2026-11-01T00:00:00Z", "2026-11-08T00:00:00Z");
    expect(calls[0].headers[SPACE_HEADER]).toBe(COMPANY);
    expect(calls[0].filters).toContainEqual(["eq", "user_id", COMPANY]);
    expect(calls[0].filters).toContainEqual(["lt", "starts_at", "2026-11-08T00:00:00Z"]);
    expect(rows).toEqual([{ space: COMPANY, event: { id: "e1" } }]);
  });

  it("keeps the other companies when one fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await eachSpace([own, worker], async (space) => {
      if (space.spaceId === COMPANY) throw new Error("boom");
      return [space.spaceId];
    });
    expect(result).toEqual({ rows: [ME], failed: [COMPANY] });
    spy.mockRestore();
  });
});

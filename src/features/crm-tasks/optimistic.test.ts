import { describe, expect, it } from "vitest";
import { applyTaskChange } from "./optimistic";
import type { CrmTask } from "./types";

const task = (id: string, extra: Partial<CrmTask> = {}) =>
  ({
    id,
    title: id,
    due_at: "2026-12-03T09:00:00Z",
    status: "open",
    completed_at: null,
    completed_by: null,
    completion_note: null,
    ...extra,
  }) as CrmTask;

describe("applyTaskChange", () => {
  const complete = { kind: "complete", id: "a", note: "  hotovo ", at: "2026-12-03T10:00:00Z", by: "u1" } as const;

  it("ticks the task in a list, with its note, and leaves the others", () => {
    const next = applyTaskChange([task("a"), task("b")], complete) as CrmTask[];
    expect(next[0]).toMatchObject({ status: "done", completion_note: "hotovo", completed_by: "u1" });
    expect(next[1]!.status).toBe("open");
  });

  it("reopens a done task and clears its finish, like the database", () => {
    const done = task("a", { status: "done", completed_at: "x", completed_by: "u1", completion_note: "n" });
    expect(applyTaskChange(done, { kind: "reopen", id: "a" })).toMatchObject({
      status: "open",
      completed_at: null,
      completed_by: null,
      completion_note: null,
    });
  });

  it("removes a deleted task from a list and a page, and counts the page down", () => {
    expect(applyTaskChange([task("a"), task("b")], { kind: "delete", id: "a" })).toEqual([task("b")]);
    expect(applyTaskChange({ rows: [task("a")], total: 7 }, { kind: "delete", id: "a" })).toEqual({
      rows: [],
      total: 6,
    });
    expect(applyTaskChange(task("a"), { kind: "delete", id: "a" })).toBeNull();
  });

  it("leaves alone what holds no tasks or not this one", () => {
    const signals = { open: 3, lastDone: {} };
    expect(applyTaskChange(signals, complete)).toBe(signals);
    const list = [task("b")];
    expect(applyTaskChange(list, complete)).toBe(list);
    expect(applyTaskChange([], complete)).toEqual([]);
    expect(applyTaskChange(undefined, complete)).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { deadlineState, previousWeek, unfinishedToCopy, weekOf, type CopyTask } from "./week-milestone";

describe("weekOf", () => {
  it("is the ISO week, Monday to Sunday", () => {
    expect(weekOf("2026-12-02")).toEqual({ week: 49, year: 2026, start: "2026-11-30", end: "2026-12-06" });
    expect(weekOf("2026-11-30")).toMatchObject({ week: 49, start: "2026-11-30" });
    expect(weekOf("2026-12-06")).toMatchObject({ week: 49, end: "2026-12-06" });
  });

  it("crosses the year as ISO weeks do", () => {
    expect(weekOf("2027-01-01")).toEqual({ week: 53, year: 2026, start: "2026-12-28", end: "2027-01-03" });
    expect(weekOf("2025-12-31")).toMatchObject({ week: 1, year: 2026, start: "2025-12-29" });
  });

  it("the previous week is seven days earlier", () => {
    expect(previousWeek(weekOf("2026-12-02"))).toEqual({
      week: 48,
      year: 2026,
      start: "2026-11-23",
      end: "2026-11-29",
    });
  });
});

describe("deadlineState", () => {
  it("counts the days left, today included as 0", () => {
    expect(deadlineState("2026-12-07", "2026-12-03")).toEqual({ kind: "left", days: 4 });
    expect(deadlineState("2026-12-03", "2026-12-03")).toEqual({ kind: "left", days: 0 });
  });

  it("is overdue the day after", () => {
    expect(deadlineState("2026-12-02", "2026-12-03")).toEqual({ kind: "overdue", days: 1 });
  });

  it("has nothing without a date or when finished", () => {
    expect(deadlineState(null, "2026-12-03")).toEqual({ kind: "none" });
    expect(deadlineState("2026-12-01", "2026-12-03", true)).toEqual({ kind: "none" });
  });
});

describe("unfinishedToCopy", () => {
  const task = (id: string, parent: string | null, status: string, position = 0): CopyTask => ({
    id,
    parent_task_id: parent,
    title: id.toUpperCase(),
    description: null,
    status,
    position,
    assignee_id: id === "b" ? "user-1" : null,
  });

  it("keeps the open tasks, parents before children, in their order", () => {
    const copied = unfinishedToCopy([
      task("c", null, "todo", 1),
      task("a", null, "in_progress", 0),
      task("a1", "a", "done", 0),
      task("b", "a", "todo", 1),
      task("d", null, "done", 2),
    ]);
    expect(copied.map((c) => [c.sourceId, c.parentSourceId, c.position])).toEqual([
      ["a", null, 0],
      ["b", "a", 0],
      ["c", null, 1],
    ]);
    expect(copied.find((c) => c.sourceId === "b")?.assigneeId).toBe("user-1");
  });

  it("copies nothing from a finished week", () => {
    expect(unfinishedToCopy([task("a", null, "done")])).toEqual([]);
  });
});

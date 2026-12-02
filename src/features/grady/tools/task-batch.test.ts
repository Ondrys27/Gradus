import { describe, expect, it } from "vitest";
import { countBatch, planTaskBatch } from "./task-batch";

describe("planTaskBatch", () => {
  it("keeps nested subtasks under their parent, parents first", () => {
    const plan = planTaskBatch([
      { title: "Video", subtasks: [{ title: "Natočit", description: "Ve 4K" }, { title: "Střih" }] },
      { title: "Zveřejnit", dueDate: "2026-12-06", assignee: "@ondra" },
    ]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.tasks.map((task) => [task.title, task.parent])).toEqual([
      ["Video", { kind: "default" }],
      ["Natočit", { kind: "batch", index: 0 }],
      ["Střih", { kind: "batch", index: 0 }],
      ["Zveřejnit", { kind: "default" }],
    ]);
    expect(plan.tasks[1].description).toBe("Ve 4K");
    expect(plan.tasks[3]).toMatchObject({ dueDate: "2026-12-06", assignee: "@ondra" });
  });

  it("builds a whole tree from a flat list by ref, whatever the order", () => {
    const plan = planTaskBatch([
      { title: "Light", parentRef: "shoot" },
      { title: "Shoot", ref: "shoot", parentRef: "video" },
      { title: "Video", ref: "video" },
      { title: "Under an existing task", parentTaskId: "00000000-0000-4000-8000-000000000001" },
    ]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const titles = plan.tasks.map((task) => task.title);
    expect(titles.indexOf("Video")).toBeLessThan(titles.indexOf("Shoot"));
    expect(titles.indexOf("Shoot")).toBeLessThan(titles.indexOf("Light"));
    const shoot = plan.tasks.find((task) => task.title === "Shoot")!;
    expect(shoot.parent).toEqual({ kind: "batch", index: titles.indexOf("Video") });
    expect(plan.tasks.find((task) => task.title.startsWith("Under"))!.parent).toEqual({
      kind: "existing",
      id: "00000000-0000-4000-8000-000000000001",
    });
  });

  it("refuses unknown and duplicate refs, two parents and a ring", () => {
    expect(planTaskBatch([{ title: "A", parentRef: "x" }])).toMatchObject({ ok: false, error: "unknownRef" });
    expect(planTaskBatch([{ title: "A", ref: "a" }, { title: "B", ref: "a" }])).toMatchObject({
      ok: false,
      error: "duplicateRef",
    });
    expect(
      planTaskBatch([{ title: "A", subtasks: [{ title: "B", parentRef: "a" }] }, { title: "C", ref: "a" }]),
    ).toMatchObject({ ok: false, error: "twoParents" });
    expect(
      planTaskBatch([
        { title: "A", ref: "a", parentRef: "b" },
        { title: "B", ref: "b", parentRef: "a" },
      ]),
    ).toMatchObject({ ok: false, error: "cycle" });
  });

  it("counts nested tasks", () => {
    expect(countBatch([{ title: "A", subtasks: [{ title: "B", subtasks: [{ title: "C" }] }] }, { title: "D" }])).toBe(4);
  });
});

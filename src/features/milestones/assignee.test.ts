import { describe, expect, it } from "vitest";
import {
  assigneeFilterValue,
  filterByAssignee,
  inheritedAssignee,
  normalizePersonName,
  openTasksByAssignee,
  parseAssigneeFilter,
  resolveAssignee,
  showsTeamBar,
  type AssigneeCandidate,
} from "./assignee";

const ME = "00000000-0000-4000-8000-000000000001";
const ONDRA = "00000000-0000-4000-8000-000000000002";
const YVETT = "00000000-0000-4000-8000-000000000003";
const YVONA = "00000000-0000-4000-8000-000000000004";
const W_ONDRA = "00000000-0000-4000-8000-0000000000a2";

const members: AssigneeCandidate[] = [
  { userId: ME, workerId: null, name: "Václav Novák", username: "vasa" },
  { userId: ONDRA, workerId: W_ONDRA, name: "Ondřej Otava", username: "ondra" },
  { userId: YVETT, workerId: null, name: "Yvett Krásná", username: null },
  { userId: YVONA, workerId: null, name: "Yvona Malá", username: null },
];

describe("resolveAssignee", () => {
  it("finds a member by account or worker id", () => {
    expect(resolveAssignee(ONDRA, members, ME)).toEqual({ ok: true, ref: { kind: "user", userId: ONDRA } });
    expect(resolveAssignee(W_ONDRA, members, ME)).toEqual({ ok: true, ref: { kind: "user", userId: ONDRA } });
    expect(resolveAssignee("00000000-0000-4000-8000-00000000ffff", members, ME)).toEqual({
      ok: false,
      error: "assigneeNotFound",
    });
  });

  it("knows me and nobody in both languages", () => {
    expect(resolveAssignee("mně", members, ME)).toEqual({ ok: true, ref: { kind: "user", userId: ME } });
    expect(resolveAssignee("me", members, ME)).toEqual({ ok: true, ref: { kind: "user", userId: ME } });
    expect(resolveAssignee("nikdo", members, ME)).toEqual({ ok: true, ref: { kind: "nobody" } });
    expect(resolveAssignee(null, members, ME)).toEqual({ ok: true, ref: { kind: "nobody" } });
  });

  it("finds @username, a whole name or a unique first name without diacritics", () => {
    expect(resolveAssignee("@ondra", members, ME)).toEqual({ ok: true, ref: { kind: "user", userId: ONDRA } });
    expect(resolveAssignee("Ondrej Otava", members, ME)).toEqual({ ok: true, ref: { kind: "user", userId: ONDRA } });
    expect(resolveAssignee("@Yvett", members, ME)).toEqual({ ok: true, ref: { kind: "user", userId: YVETT } });
    expect(resolveAssignee("Yv", members, ME)).toEqual({ ok: false, error: "assigneeAmbiguous" });
    expect(resolveAssignee("@pepa", members, ME)).toEqual({ ok: false, error: "assigneeNotFound" });
  });

  it("passes an e-mail on to be looked up", () => {
    expect(resolveAssignee("ondra@example.com", members, ME)).toEqual({
      ok: true,
      ref: { kind: "email", email: "ondra@example.com" },
    });
  });

  it("normalizes names", () => {
    expect(normalizePersonName("  @Ondřej   Otava ")).toBe("ondrej otava");
  });
});

describe("inheritedAssignee", () => {
  it("a subtask works for whoever works on its parent", () => {
    const tasks = [{ id: "p", assignee_id: ONDRA }, { id: "q", assignee_id: null }];
    expect(inheritedAssignee(tasks, "p")).toBe(ONDRA);
    expect(inheritedAssignee(tasks, "q")).toBeNull();
    expect(inheritedAssignee(tasks, null)).toBeNull();
  });
});

describe("filterByAssignee", () => {
  const tasks = [
    { id: "a", parent_task_id: null, assignee_id: null, status: "todo" },
    { id: "a1", parent_task_id: "a", assignee_id: ME, status: "todo" },
    { id: "a2", parent_task_id: "a", assignee_id: ONDRA, status: "done" },
    { id: "b", parent_task_id: null, assignee_id: ONDRA, status: "todo" },
  ];

  it("everyone keeps everything", () => {
    expect(filterByAssignee(tasks, { kind: "all" }, ME).tasks).toHaveLength(4);
  });

  it("mine keeps my tasks and the tasks above them, dimmed", () => {
    const result = filterByAssignee(tasks, { kind: "mine" }, ME);
    expect(result.tasks.map((t) => t.id)).toEqual(["a", "a1"]);
    expect([...result.context]).toEqual(["a"]);
  });

  it("by person and nobody", () => {
    expect(filterByAssignee(tasks, { kind: "person", userId: ONDRA }, ME).tasks.map((t) => t.id)).toEqual([
      "a",
      "a2",
      "b",
    ]);
    expect(filterByAssignee(tasks, { kind: "nobody" }, ME).tasks.map((t) => t.id)).toEqual(["a"]);
  });

  it("counts open tasks per person", () => {
    expect(openTasksByAssignee(tasks)).toEqual(new Map([[ME, 1], [ONDRA, 1]]));
  });

  it("round-trips through the address", () => {
    for (const filter of [
      { kind: "all" } as const,
      { kind: "mine" } as const,
      { kind: "nobody" } as const,
      { kind: "person", userId: ONDRA } as const,
    ]) {
      const value = assigneeFilterValue(filter);
      expect(parseAssigneeFilter(new URLSearchParams(value ? { who: value } : {}))).toEqual(filter);
    }
  });
});

describe("showsTeamBar", () => {
  const all = { kind: "all" } as const;

  it("stays hidden for an account alone in its company", () => {
    expect(showsTeamBar([], all, ME, 0)).toBe(false);
    expect(showsTeamBar([{ assignee_id: null }, { assignee_id: ME }], all, ME, 0)).toBe(false);
  });

  it("shows with someone else in the company or a task of someone else", () => {
    expect(showsTeamBar([], all, ME, 1)).toBe(true);
    expect(showsTeamBar([{ assignee_id: ONDRA }], all, ME, 0)).toBe(true);
  });

  it("shows while a filter from the address is on, so it can be turned off", () => {
    expect(showsTeamBar([], { kind: "mine" }, ME, 0)).toBe(true);
    expect(showsTeamBar([], { kind: "person", userId: ONDRA }, ME, 0)).toBe(true);
  });
});

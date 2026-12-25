import { describe, expect, it } from "vitest";
import type { MapDoc, MapNode } from "./map-doc";
import { mergeRemoved, removedBranches, restoreBranch, REMOVED_KEEP } from "./removed-branches";

const n = (id: string, title: string, children: MapNode[] = []): MapNode => ({ id, title, children });
const doc = (...children: MapNode[]): MapDoc => ({ type: "mindmap", version: 1, root: n("r", "Root", children) });

describe("removed branches", () => {
  it("finds only the top-most removed branch", () => {
    const before = doc(n("a", "A", [n("a1", "A1")]), n("b", "B"));
    const after = doc(n("b", "B"));
    const found = removedBranches(before, after);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ parentId: "r", branch: { id: "a" } });
  });

  it("does not count a moved node as removed", () => {
    const before = doc(n("a", "A", [n("a1", "A1")]), n("b", "B"));
    const after = doc(n("a", "A"), n("b", "B", [n("a1", "A1")]));
    expect(removedBranches(before, after)).toEqual([]);
  });

  it("ignores empty nodes", () => {
    expect(removedBranches(doc(n("a", "")), doc())).toEqual([]);
  });

  it("restores under the old parent, or the centre when it is gone", () => {
    const item = { at: 1, parentId: "b", branch: n("a", "A") };
    expect(restoreBranch(doc(n("b", "B")), item).root.children[0]!.children[0]!.id).toBe("a");
    expect(restoreBranch(doc(n("c", "C")), item).root.children.map((c) => c.id)).toEqual(["c", "a"]);
  });

  it("does not restore twice", () => {
    const item = { at: 1, parentId: "r", branch: n("a", "A") };
    const once = restoreBranch(doc(), item);
    expect(restoreBranch(once, item)).toBe(once);
  });

  it("keeps the newest, within the limit and 30 days", () => {
    const now = Date.now();
    const old = [{ at: now - 40 * 86_400_000, parentId: "r", branch: n("x", "X") }];
    const fresh = Array.from({ length: 25 }, (_, i) => ({ parentId: "r", branch: n(`f${i}`, "F") }));
    const merged = mergeRemoved(old, fresh, now);
    expect(merged).toHaveLength(REMOVED_KEEP);
    expect(merged.some((m) => m.branch.id === "x")).toBe(false);
  });
});

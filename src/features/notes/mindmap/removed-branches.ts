/**
 * A safety net for branches taken out of a map: whatever a change removes
 * (a deleted node, a replaced import, a rejected suggestion) is kept on this
 * device for 30 days, so it can come back even after the map was closed and
 * the undo steps are gone. Only on this device, nothing leaves it.
 */
import type { MapDoc, MapNode } from "./map-doc";

export const REMOVED_KEEP = 20;
export const REMOVED_DAYS = 30;

export type RemovedBranch = { at: number; parentId: string; branch: MapNode };

const ids = (node: MapNode, into = new Set<string>()): Set<string> => {
  into.add(node.id);
  for (const child of node.children) ids(child, into);
  return into;
};

export function countBranch(node: MapNode): number {
  return 1 + node.children.reduce((sum, child) => sum + countBranch(child), 0);
}

/** Top-most branches that were in `before` and are gone from `after` (moved nodes stay, so they do not count). */
export function removedBranches(before: MapDoc, after: MapDoc): Array<{ parentId: string; branch: MapNode }> {
  const kept = ids(after.root);
  const found: Array<{ parentId: string; branch: MapNode }> = [];
  const walk = (node: MapNode) => {
    for (const child of node.children) {
      if (kept.has(child.id)) walk(child);
      else found.push({ parentId: node.id, branch: child });
    }
  };
  walk(before.root);
  // A branch with nothing in it (a node just added and left empty) is not worth keeping.
  return found.filter(({ branch }) => branch.title.trim() !== "" || branch.children.length > 0);
}

/** Adds the new ones in front, drops the old and the surplus. */
export function mergeRemoved(
  list: readonly RemovedBranch[],
  fresh: ReadonlyArray<{ parentId: string; branch: MapNode }>,
  now: number,
): RemovedBranch[] {
  const limit = now - REMOVED_DAYS * 86_400_000;
  const added = fresh.map((item) => ({ at: now, ...item }));
  return [...added, ...list].filter((item) => item.at >= limit).slice(0, REMOVED_KEEP);
}

/** Puts a branch back under its old parent (or the centre when that is gone), at the end. */
export function restoreBranch(doc: MapDoc, item: RemovedBranch): MapDoc {
  const present = ids(doc.root);
  if (present.has(item.branch.id)) return doc;
  const clash = [...ids(item.branch)].some((id) => present.has(id));
  if (clash) return doc;
  const attach = (node: MapNode): MapNode =>
    node.id === item.parentId
      ? { ...node, children: [...node.children, item.branch] }
      : { ...node, children: node.children.map(attach) };
  const parentThere = present.has(item.parentId);
  return {
    ...doc,
    root: parentThere
      ? attach(doc.root)
      : { ...doc.root, children: [...doc.root.children, item.branch] },
  };
}

const keyOf = (noteId: string) => `gradus.map.removed.${noteId}`;

export function loadRemoved(noteId: string, now = Date.now()): RemovedBranch[] {
  try {
    const raw = window.localStorage.getItem(keyOf(noteId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const limit = now - REMOVED_DAYS * 86_400_000;
    return parsed.filter(
      (item): item is RemovedBranch =>
        !!item && typeof item.at === "number" && item.at >= limit && typeof item.parentId === "string" && !!item.branch?.id,
    );
  } catch {
    return [];
  }
}

export function saveRemoved(noteId: string, list: readonly RemovedBranch[]) {
  try {
    if (list.length === 0) window.localStorage.removeItem(keyOf(noteId));
    else window.localStorage.setItem(keyOf(noteId), JSON.stringify(list));
  } catch {
    // Storage full or refused: the undo steps still work.
  }
}

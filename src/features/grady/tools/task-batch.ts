/**
 * A batch of new milestone tasks as Grady and the connector send it (34.1),
 * without I/O: nested `subtasks`, or a flat list where a task names its
 * parent by the `ref` of another task of the same call (`parentRef`) or by
 * the id of an existing task (`parentTaskId`), so a whole tree goes in one
 * call. The plan lists the tasks parents first; Vitest in task-batch.test.ts.
 */

export type BatchReward = { amount: number; currency: string };

export type BatchNode = {
  title: string;
  description?: string;
  dueDate?: string;
  /** An account id, "me", "@name", a name or an e-mail of a member. */
  assignee?: string;
  ref?: string;
  parentRef?: string;
  parentTaskId?: string;
  reward?: BatchReward;
  subtasks?: BatchNode[];
};

export type PlannedParent =
  | { kind: "batch"; index: number }
  | { kind: "existing"; id: string }
  /** The call's own place: the milestone's top level or add_tasks' parentTaskId. */
  | { kind: "default" };

export type PlannedTask = {
  title: string;
  description: string;
  dueDate: string | null;
  assignee: string | null;
  reward: BatchReward | null;
  parent: PlannedParent;
};

export type BatchError = "duplicateRef" | "unknownRef" | "twoParents" | "cycle";

export function countBatch(nodes: readonly BatchNode[] | undefined): number {
  return (nodes ?? []).reduce((sum, node) => sum + 1 + countBatch(node.subtasks), 0);
}

type Flat = { node: BatchNode; nestedParent: number | null };

export function planTaskBatch(
  nodes: readonly BatchNode[],
): { ok: true; tasks: PlannedTask[] } | { ok: false; error: BatchError; detail?: string } {
  // Every node once, with the node it is nested in.
  const flat: Flat[] = [];
  const walk = (list: readonly BatchNode[], parent: number | null) => {
    for (const node of list) {
      const index = flat.length;
      flat.push({ node, nestedParent: parent });
      if (node.subtasks?.length) walk(node.subtasks, index);
    }
  };
  walk(nodes, null);

  const byRef = new Map<string, number>();
  for (const [index, { node }] of flat.entries()) {
    const ref = node.ref?.trim();
    if (!ref) continue;
    if (byRef.has(ref)) return { ok: false, error: "duplicateRef", detail: ref };
    byRef.set(ref, index);
  }

  // The parent of each node, by its position in `flat`.
  const parents: PlannedParent[] = [];
  for (const { node, nestedParent } of flat) {
    const given = [nestedParent !== null, !!node.parentRef?.trim(), !!node.parentTaskId].filter(Boolean);
    if (given.length > 1) return { ok: false, error: "twoParents", detail: node.title };
    if (nestedParent !== null) parents.push({ kind: "batch", index: nestedParent });
    else if (node.parentRef?.trim()) {
      const index = byRef.get(node.parentRef.trim());
      if (index === undefined) return { ok: false, error: "unknownRef", detail: node.parentRef };
      parents.push({ kind: "batch", index });
    } else if (node.parentTaskId) parents.push({ kind: "existing", id: node.parentTaskId });
    else parents.push({ kind: "default" });
  }

  // Parents before children; a ring of refs never ends.
  const order: number[] = [];
  const state = new Array<0 | 1 | 2>(flat.length).fill(0);
  const visit = (index: number): boolean => {
    if (state[index] === 2) return true;
    if (state[index] === 1) return false;
    state[index] = 1;
    const parent = parents[index];
    if (parent.kind === "batch" && !visit(parent.index)) return false;
    state[index] = 2;
    order.push(index);
    return true;
  };
  for (let index = 0; index < flat.length; index += 1) {
    if (!visit(index)) return { ok: false, error: "cycle" };
  }

  const position = new Map(order.map((index, at) => [index, at]));
  return {
    ok: true,
    tasks: order.map((index) => {
      const { node } = flat[index];
      const parent = parents[index];
      return {
        title: node.title.trim(),
        description: node.description?.trim() ?? "",
        dueDate: node.dueDate ?? null,
        assignee: node.assignee?.trim() || null,
        reward: node.reward ?? null,
        parent: parent.kind === "batch" ? { kind: "batch", index: position.get(parent.index)! } : parent,
      };
    }),
  };
}

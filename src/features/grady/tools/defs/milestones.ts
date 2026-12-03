import { z } from "zod";
import {
  assignTasks,
  createMilestone,
  createTask,
  createWeekMilestone,
  deleteTask,
  findWeekMilestone,
  moveTask,
  nextMilestonePosition,
  setMilestoneStatus,
  setTaskStatus,
  updateMilestone,
  updateTask,
} from "@/features/milestones/ops";
import { DESCRIPTION_MAX, REWARD_MAX, TITLE_MAX } from "@/features/milestones/schemas";
import { nextPosition, openSubtasks, subtreeIds, taskDepth } from "@/features/milestones/task-tree";
import { MILESTONE_COLUMNS, type Task } from "@/features/milestones/types";
import { resolveAssignee } from "@/features/milestones/assignee";
import { fetchActiveMembers } from "@/features/account/active-members-data";
import { countBatch, planTaskBatch, type BatchNode, type BatchReward } from "../task-batch";
import type { Json } from "@/types/database";
import { readRow, type UndoRecord } from "../records";
import { defineTool, ToolError, type ToolContext } from "../types";
import {
  deleted,
  hrefs,
  inserted,
  isoDate,
  mustFind,
  ops,
  quoted,
  READ_LIMIT,
  today,
  updated,
  uuid,
} from "./shared";
import { previousWeek, weekOf } from "@/features/milestones/week-milestone";
import { addDaysIso } from "@/features/calendar/calendar-logic";
import { formatDayMonth } from "@/lib/format";
import { checkReviews, taskExtras } from "./task-extras";

/** The right that opens ticking and editing one's own task of a milestone. */
const ASSIGNEE_RIGHT = { section: "tasks", action: "view" } as const;

/** Tasks Grady adds with one call; a bigger plan is an import of a mind map. */
const TASKS_PER_CALL = 50;
const TREE_TASKS = 2000;

const title = z.string().trim().min(1).max(TITLE_MAX);
/** Who works on a task: as the user names them; resolved against the company's members. */
const assignee = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe(
    "Who works on it: a user id from list_people, 'me', '@name' or a name, or a member's e-mail. Left out on a subtask = the parent's.",
  );
const reward = z
  .object({
    amount: z.number().positive().max(10_000_000),
    currency: z.string().regex(/^[A-Z]{3}$/),
  })
  .describe("A reward for completing it (only the owner of a company with reward plans).");
const leaf = z.object({
  title,
  description: z.string().trim().max(DESCRIPTION_MAX).optional(),
  dueDate: isoDate.optional(),
  assignee: assignee.optional(),
  ref: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .optional()
    .describe("A name of this task inside this call, so others can name it as parentRef."),
  parentRef: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .optional()
    .describe("The ref of another task of this call to put this one under."),
  parentTaskId: uuid.optional().describe("An existing task of the milestone to put this one under."),
  reward: reward.optional(),
});
const level2 = leaf.extend({ subtasks: z.array(leaf).max(TASKS_PER_CALL).optional() });
const level1 = leaf.extend({ subtasks: z.array(level2).max(TASKS_PER_CALL).optional() });

const tasksField = z
  .array(level1)
  .max(TASKS_PER_CALL)
  .refine((nodes) => countBatch(nodes) <= TASKS_PER_CALL, `at most ${TASKS_PER_CALL} tasks`);

type TreeRow = Pick<Task, "id" | "parent_task_id" | "position" | "status" | "title"> & {
  assignee_id?: string | null;
};

async function milestoneTasks(ctx: ToolContext, milestoneId: string): Promise<TreeRow[]> {
  const { data, error } = await ctx.db
    .from("tasks")
    .select("id, parent_task_id, position, status, title, assignee_id")
    .eq("user_id", ctx.workspaceId)
    .eq("milestone_id", milestoneId)
    .limit(TREE_TASKS);
  if (error) throw error;
  return data;
}

/**
 * The account ids of the people named (an id, "me", "@name", a name, an
 * e-mail), all at once before anything is written; null = nobody. Throws
 * assigneeNotFound / assigneeAmbiguous with the name the model gave.
 */
export async function resolvePeople(
  ctx: ToolContext,
  refs: readonly (string | null | undefined)[],
): Promise<Map<string, string | null>> {
  const wanted = [...new Set(refs.filter((ref): ref is string => !!ref?.trim()))];
  const out = new Map<string, string | null>();
  if (wanted.length === 0) return out;
  const members = await fetchActiveMembers(ctx.db, ctx.workspaceId);
  for (const ref of wanted) {
    const found = resolveAssignee(ref, members, ctx.userId);
    if (!found.ok) {
      throw new ToolError(
        found.error,
        found.error === "assigneeAmbiguous"
          ? `Several people of the company match "${ref}"; use list_people and give the user id.`
          : `Nobody active in the company matches "${ref}"; use list_people.`,
      );
    }
    if (found.ref.kind === "nobody") out.set(ref, null);
    else if (found.ref.kind === "user") out.set(ref, found.ref.userId);
    else {
      const { data, error } = await ctx.db.rpc("space_member_by_email", {
        _space: ctx.workspaceId,
        _email: found.ref.email,
      });
      if (error) throw error;
      if (!data) {
        throw new ToolError("assigneeNotFound", `Nobody active in the company has the e-mail "${ref}".`);
      }
      out.set(ref, data);
    }
  }
  return out;
}

/**
 * Inserts a batch (34.1: nested or by ref, with description, due date,
 * assignee and reward) under `parentId`, parents before children, each
 * through the shared write. A subtask without an assignee works for whoever
 * works on its parent. Prices are set after the tasks; one that can not be
 * set (no reward plan, not the owner) is reported, the task stays.
 */
async function insertBatch(
  ctx: ToolContext,
  milestoneId: string,
  parentId: string | null,
  nodes: BatchNode[],
  existing: TreeRow[],
  records: UndoRecord[],
): Promise<{ ids: string[]; rewardsNotSet: string[] }> {
  const plan = planTaskBatch(nodes);
  if (!plan.ok) {
    throw new ToolError("invalid", `The tasks do not fit together (${plan.error}${plan.detail ? `: ${plan.detail}` : ""}).`);
  }
  const people = await resolvePeople(ctx, plan.tasks.map((task) => task.assignee));
  const rows = [...existing];
  for (const task of plan.tasks) {
    if (task.parent.kind === "existing" && !rows.some((row) => row.id === (task.parent as { id: string }).id)) {
      throw new ToolError("notFound", "A parentTaskId is not a task of this milestone.");
    }
  }
  const created: TreeRow[] = [];
  const ids: string[] = [];
  const priced: { id: string; reward: BatchReward }[] = [];
  for (const task of plan.tasks) {
    const parent =
      task.parent.kind === "batch"
        ? created[task.parent.index].id
        : task.parent.kind === "existing"
          ? task.parent.id
          : parentId;
    const depth = parent ? taskDepth(rows, parent) + 1 : 0;
    const assigneeId = task.assignee
      ? (people.get(task.assignee) ?? null)
      : (rows.find((row) => row.id === parent)?.assignee_id ?? null);
    const row = await createTask(ops(ctx), {
      workspaceId: ctx.workspaceId,
      milestoneId,
      parentId: parent,
      input: {
        title: task.title,
        description: task.description,
        status: "todo",
        due_date: task.dueDate,
        assignee_id: assigneeId,
      },
      position: nextPosition(rows as Task[], parent),
      depth,
      where: "grady",
      me: ctx.userId,
    });
    rows.push(row);
    created.push(row);
    records.push(inserted("tasks", row.id));
    ids.push(row.id);
    if (task.reward) priced.push({ id: row.id, reward: task.reward });
  }
  const rewardsNotSet: string[] = [];
  for (const { id, reward } of priced) {
    const { error } = await ctx.db.rpc("reward_set_price", {
      _source_kind: "task",
      _source_id: id,
      _amount: reward.amount,
      _currency: reward.currency,
    });
    if (error) rewardsNotSet.push(id);
  }
  return { ids, rewardsNotSet };
}

/**
 * What the database changed on its own next to the change (a done parent or
 * milestone reopened by a new or unticked task), so Undo puts it back too.
 */
async function statusSnapshot(ctx: ToolContext, milestoneId: string) {
  const [milestone, tasks] = await Promise.all([
    readRow(ctx.db, "milestones", { id: milestoneId }, ["id", "status"]),
    milestoneTasks(ctx, milestoneId),
  ]);
  return {
    milestone: (milestone?.status as string | undefined) ?? null,
    tasks: new Map(tasks.map((t) => [t.id, t.status])),
    rows: tasks,
  };
}

/**
 * The statuses the database changed next to the change, as records in the
 * order Undo needs them: Undo works from the last record to the first, so
 * the milestone comes first and the tasks from the top level down; a parent
 * is then done again only after everything below it is.
 */
async function sideEffects(
  ctx: ToolContext,
  milestoneId: string,
  before: Awaited<ReturnType<typeof statusSnapshot>>,
  skip: Set<string>,
): Promise<UndoRecord[]> {
  const after = await statusSnapshot(ctx, milestoneId);
  const changed: { id: string; status: string; depth: number }[] = [];
  for (const [id, status] of before.tasks) {
    if (skip.has(id)) continue;
    const now = after.tasks.get(id);
    if (now && now !== status) changed.push({ id, status, depth: taskDepth(after.rows, id) });
  }
  changed.sort((a, b) => a.depth - b.depth);
  const records: UndoRecord[] = [];
  if (before.milestone && after.milestone && before.milestone !== after.milestone) {
    records.push(updated("milestones", milestoneId, { status: before.milestone }));
  }
  for (const item of changed) {
    records.push(updated("tasks", item.id, { status: item.status } as Record<string, Json>));
  }
  return records;
}

/** A milestone the user may share (the company's owner or its author), with a valid target. */
async function readSharable(
  ctx: ToolContext,
  input: { milestoneId: string; target: string; targetId?: string },
) {
  const milestone = await mustFind(
    ctx.db
      .from("milestones")
      .select("id, title")
      .eq("user_id", ctx.workspaceId)
      .eq("id", input.milestoneId)
      .maybeSingle(),
  );
  if (input.target !== "space" && !input.targetId) throw new ToolError("invalid");
  const { data, error } = await ctx.db.rpc("milestone_my_role", { _milestone: milestone.id });
  if (error) throw error;
  if (!data?.[0]?.can_share) {
    throw new ToolError("forbidden", "Only the company's owner or the milestone's author shares it.");
  }
  return milestone;
}

export const milestoneTools = [
  defineTool({
    name: "create_milestone",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Create a new milestone, optionally with its tasks in one call (up to 50): each with a description, due date, assignee and reward, nested as subtasks (three levels) or as a flat tree by ref / parentRef. Use it when the user asks to plan a goal or put steps into milestones. For a week's milestone use create_week_milestone.",
    input: z.object({
      title,
      description: z.string().trim().max(DESCRIPTION_MAX).optional(),
      category: z.enum(["work", "personal"]).optional(),
      targetDate: isoDate.optional(),
      reward: z.string().trim().max(REWARD_MAX).optional(),
      tasks: tasksField.optional(),
    }),
    describe: (input, t) =>
      t("create_milestone", { title: quoted(input.title), count: countBatch(input.tasks) }),
    async execute(ctx, input) {
      const milestone = await createMilestone(ops(ctx), {
        workspaceId: ctx.workspaceId,
        input: {
          title: input.title,
          description: input.description ?? "",
          category: input.category ?? "work",
          tag: "",
          target_date: input.targetDate ?? null,
          reward: input.reward ?? "",
        },
        position: await nextMilestonePosition(ops(ctx), ctx.workspaceId),
        where: "grady",
      });
      const records: UndoRecord[] = [inserted("milestones", milestone.id)];
      const { ids: taskIds, rewardsNotSet } = await insertBatch(
        ctx,
        milestone.id,
        null,
        input.tasks ?? [],
        [],
        records,
      );
      return {
        output: {
          milestoneId: milestone.id,
          taskIds,
          ...(rewardsNotSet.length ? { rewardsNotSet } : {}),
        },
        records,
        href: hrefs.milestone(milestone.id),
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard"],
  }),

  defineTool({
    name: "update_milestone",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Change a milestone's title, description, category, target date or reward. Only the fields given change.",
    input: z.object({
      milestoneId: uuid,
      title: title.optional(),
      description: z.string().trim().max(DESCRIPTION_MAX).optional(),
      category: z.enum(["work", "personal"]).optional(),
      targetDate: isoDate.nullable().optional(),
      reward: z.string().trim().max(REWARD_MAX).optional(),
    }),
    describe: (input, t) => t("update_milestone", { title: quoted(input.title ?? "") }),
    async execute(ctx, input) {
      const row = await mustFind(
        ctx.db
          .from("milestones")
          .select(MILESTONE_COLUMNS)
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.milestoneId)
          .maybeSingle(),
      );
      const next = {
        title: input.title ?? row.title,
        description: input.description ?? row.description ?? "",
        category: input.category ?? row.category,
        tag: row.tag ?? "",
        target_date: input.targetDate === undefined ? row.target_date : input.targetDate,
        reward: input.reward ?? row.reward ?? "",
      };
      await updateMilestone(ops(ctx), row.id, next);
      return {
        output: { milestoneId: row.id },
        records: [
          updated("milestones", row.id, {
            title: row.title,
            description: row.description,
            category: row.category,
            target_date: row.target_date,
            reward: row.reward,
          }),
        ],
        summary: ctx.t("update_milestone", { title: quoted(next.title) }),
        href: hrefs.milestone(row.id),
      };
    },
    undoable: true,
    invalidates: ["milestones"],
  }),

  defineTool({
    name: "add_tasks",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Add tasks to an existing milestone (up to 50 in one call), at the top level or under a task (parentTaskId). Each task may have a description, due date, assignee (a member: user id, 'me', '@name' or e-mail) and reward; build a whole tree in one call with nested subtasks or with ref / parentRef between tasks of the call. Find the milestone id with list_milestones or search_records first.",
    input: z.object({
      milestoneId: uuid,
      parentTaskId: uuid.optional(),
      tasks: tasksField.refine((nodes) => nodes.length > 0),
    }),
    describe: (input, t) =>
      t("add_tasks", {
        count: countBatch(input.tasks),
        title: quoted(input.tasks[0]?.title ?? ""),
      }),
    async execute(ctx, input) {
      const milestone = await mustFind(
        ctx.db
          .from("milestones")
          .select("id, title")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.milestoneId)
          .maybeSingle(),
      );
      const existing = await milestoneTasks(ctx, milestone.id);
      if (input.parentTaskId && !existing.some((task) => task.id === input.parentTaskId)) {
        throw new ToolError("notFound");
      }
      if (existing.length + countBatch(input.tasks) > TREE_TASKS)
        throw new ToolError("tooManyTasks");
      const before = await statusSnapshot(ctx, milestone.id);
      const records: UndoRecord[] = [];
      const { ids, rewardsNotSet } = await insertBatch(
        ctx,
        milestone.id,
        input.parentTaskId ?? null,
        input.tasks,
        existing,
        records,
      );
      // Undo deletes the new tasks first, then puts back what they reopened.
      const effects = await sideEffects(ctx, milestone.id, before, new Set(ids));
      return {
        output: {
          milestoneId: milestone.id,
          taskIds: ids,
          ...(rewardsNotSet.length ? { rewardsNotSet } : {}),
        },
        records: [...effects, ...records],
        summary: ctx.t("add_tasks_to", {
          count: ids.length,
          title: quoted(input.tasks[0]?.title ?? ""),
          milestone: quoted(milestone.title),
        }),
        href: hrefs.milestone(milestone.id),
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard"],
  }),

  defineTool({
    name: "update_task",
    section: "milestones",
    action: "update",
    // Whoever works on a task changes its status, description and due date
    // without the Milestones right, as in the Tasks section (34.1); the
    // database lets them change nothing else (tasks_assignee_guard).
    alsoAllowedBy: ASSIGNEE_RIGHT,
    kind: "write",
    risk: "instant",
    description:
      "Rename a milestone task or change its description, due date or assignee (null = nobody). Someone who only works on the task (without the right to change its milestone) changes only its description and due date. To tick or untick it use set_task_status; to give several tasks to someone use assign_tasks.",
    input: z.object({
      taskId: uuid,
      title: title.optional(),
      description: z.string().trim().max(DESCRIPTION_MAX).optional(),
      dueDate: isoDate.nullable().optional(),
      assignee: assignee.nullable().optional(),
    }),
    describe: (input, t) => t("update_task", { title: quoted(input.title ?? "") }),
    async execute(ctx, input) {
      const task = await mustFind(
        ctx.db
          .from("tasks")
          .select("id, milestone_id, title, description, status, due_date, assignee_id")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.taskId)
          .maybeSingle(),
      );
      const people = await resolvePeople(ctx, [input.assignee]);
      const next = {
        title: input.title ?? task.title,
        description: input.description ?? task.description ?? "",
        status: task.status,
        due_date: input.dueDate === undefined ? task.due_date : input.dueDate,
        ...(input.assignee === undefined
          ? {}
          : { assignee_id: input.assignee === null ? null : (people.get(input.assignee) ?? null) }),
      };
      if (!(await updateTask(ops(ctx), task.id, next))) {
        throw new ToolError("forbidden", "The user may not change this task.");
      }
      return {
        output: { taskId: task.id, assigneeId: next.assignee_id ?? task.assignee_id },
        records: [
          updated("tasks", task.id, {
            title: task.title,
            description: task.description,
            due_date: task.due_date,
            ...(input.assignee === undefined ? {} : { assignee_id: task.assignee_id }),
          }),
        ],
        summary: ctx.t("update_task", { title: quoted(next.title) }),
        href: hrefs.milestone(task.milestone_id),
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard"],
  }),

  defineTool({
    name: "set_task_status",
    section: "milestones",
    action: "update",
    // Whoever works on a task changes its status, description and due date
    // without the Milestones right, as in the Tasks section (34.1); the
    // database lets them change nothing else (tasks_assignee_guard).
    alsoAllowedBy: ASSIGNEE_RIGHT,
    kind: "write",
    risk: "instant",
    description:
      "Tick a milestone task as done, or put it back to open. A task with open subtasks can not be ticked until they are all done, nor one that waits for another task (relay). When comments on it still ask for work, ask the user whether they are handled and pass reviewsHandled true (they are then marked resolved). Never completes the milestone itself.",
    input: z.object({ taskId: uuid, done: z.boolean(), reviewsHandled: z.boolean().optional() }),
    describe: (input, t) => t(input.done ? "task_done" : "task_reopened", { title: "" }),
    async execute(ctx, input) {
      const task = await mustFind(
        ctx.db
          .from("tasks")
          .select("id, milestone_id, title, status")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.taskId)
          .maybeSingle(),
      );
      const tasks = await milestoneTasks(ctx, task.milestone_id);
      const status = input.done ? "done" : "todo";
      if (input.done && openSubtasks(tasks as Task[], task.id) > 0) {
        throw new ToolError("openSubtasks", "The task has open subtasks; they must be done first.");
      }
      if (input.done && task.status !== "done") {
        const { data: blockers } = await ctx.db.rpc("task_open_blockers", {
          _kind: "milestone",
          _id: task.id,
        });
        if ((blockers ?? 0) > 0) {
          throw new ToolError("blocked", "The task waits for another task (a relay); that one must be done first.");
        }
        await checkReviews(ctx, { kind: "milestone", id: task.id }, input.reviewsHandled);
      }
      const before = await statusSnapshot(ctx, task.milestone_id);
      const changed = await setTaskStatus(ops(ctx), {
        id: task.id,
        status,
        previous: task.status,
        depth: taskDepth(tasks, task.id),
        where: "milestone",
      });
      if (!changed) throw new ToolError("forbidden", "The user may not change this task.");
      const effects = await sideEffects(ctx, task.milestone_id, before, new Set([task.id]));
      return {
        output: { taskId: task.id, status },
        // Undo puts the task back first, then what its change reopened above it.
        records: [...effects, updated("tasks", task.id, { status: task.status })],
        summary: ctx.t(input.done ? "task_done" : "task_reopened", { title: quoted(task.title) }),
        href: hrefs.milestone(task.milestone_id),
        awards:
          input.done && task.status !== "done"
            ? [{ reason: "task_completed", refId: task.id }]
            : [],
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard", "game"],
  }),

  defineTool({
    name: "move_task",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Move a milestone task (with its subtasks) under another task of the same milestone, or to the top level (parentTaskId null), at a place among its new siblings (0 = first; leave out for last).",
    input: z.object({
      taskId: uuid,
      parentTaskId: uuid.nullable(),
      position: z.number().int().min(0).max(10_000).optional(),
    }),
    describe: (_input, t) => t("move_task", { title: "" }),
    async execute(ctx, input) {
      const task = await mustFind(
        ctx.db
          .from("tasks")
          .select("id, milestone_id, title, parent_task_id, position")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.taskId)
          .maybeSingle(),
      );
      const tasks = await milestoneTasks(ctx, task.milestone_id);
      if (input.parentTaskId && !tasks.some((row) => row.id === input.parentTaskId))
        throw new ToolError("notFound");
      if (input.parentTaskId && subtreeIds(tasks as Task[], task.id).has(input.parentTaskId))
        throw new ToolError("cycle");
      const siblings = tasks.filter(
        (row) => row.parent_task_id === input.parentTaskId && row.id !== task.id,
      );
      const position = Math.min(input.position ?? siblings.length, siblings.length);
      const depthOf = (parentId: string | null) => (parentId ? taskDepth(tasks, parentId) + 1 : 0);
      const index = tasks
        .filter((row) => row.parent_task_id === task.parent_task_id)
        .sort((a, b) => a.position - b.position)
        .findIndex((row) => row.id === task.id);
      const result = await moveTask(ops(ctx), {
        taskId: task.id,
        parentId: input.parentTaskId,
        position,
        via: "menu",
        depth: depthOf(input.parentTaskId),
        levelChanged: depthOf(input.parentTaskId) !== depthOf(task.parent_task_id),
      });
      if (!result.ok) throw new ToolError(result.error);
      return {
        output: { taskId: task.id },
        records: [
          updated("tasks", task.id, {
            parent_task_id: task.parent_task_id,
            position: Math.max(0, index),
          }),
        ],
        summary: ctx.t("move_task", { title: quoted(task.title) }),
        href: hrefs.milestone(task.milestone_id),
      };
    },
    undoable: true,
    // Back through move_task(), so the siblings are numbered as the database numbers them.
    async undo(ctx, records) {
      const record = records[0];
      if (!record) return { ok: true };
      const row = await readRow(ctx.db, "tasks", record.match, [
        "id",
        "updated_at",
        "parent_task_id",
      ]);
      if (!row) return { ok: false, reason: "gone" };
      if (record.stamp && Date.parse(String(row.updated_at)) !== Date.parse(record.stamp)) {
        return { ok: false, reason: "changed" };
      }
      const result = await moveTask(ops(ctx), {
        taskId: String(record.match.id),
        parentId: (record.before?.parent_task_id as string | null) ?? null,
        position: Number(record.before?.position ?? 0),
        via: "undo",
        depth: 0,
        levelChanged: row.parent_task_id !== (record.before?.parent_task_id ?? null),
      });
      return result.ok ? { ok: true } : { ok: false, reason: "failed" };
    },
    invalidates: ["milestones"],
  }),

  defineTool({
    name: "delete_task",
    level: "delete",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "confirm",
    description:
      "Delete a milestone task together with all its subtasks (Undo brings them back for 24 hours). The user confirms it first.",
    input: z.object({ taskId: uuid }),
    describe: (_input, t) => t("delete_task", { title: "", count: 0 }),
    async prepare(ctx, input) {
      const task = await mustFind(
        ctx.db
          .from("tasks")
          .select("id, milestone_id, title")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.taskId)
          .maybeSingle(),
      );
      const below =
        subtreeIds((await milestoneTasks(ctx, task.milestone_id)) as Task[], task.id).size - 1;
      return {
        summary: ctx.t("delete_task", { title: quoted(task.title), count: Math.max(0, below) }),
        href: hrefs.milestone(task.milestone_id),
      };
    },
    async execute(ctx, input) {
      const task = await mustFind(
        ctx.db
          .from("tasks")
          .select("id, milestone_id, title")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.taskId)
          .maybeSingle(),
      );
      const subtree = subtreeIds((await milestoneTasks(ctx, task.milestone_id)) as Task[], task.id);
      const removed = subtree.size;
      // The rows as they were, for Undo: parents go back before their subtasks.
      const { data: full, error } = await ctx.db
        .from("tasks")
        .select(
          "id, milestone_id, parent_task_id, position, status, title, description, due_date, template_id, assignee_id",
        )
        .eq("user_id", ctx.workspaceId)
        .in("id", [...subtree].slice(0, TREE_TASKS));
      if (error) throw error;
      const byId = new Map(full.map((row) => [row.id, row]));
      const records = [...subtree]
        .map((id) => byId.get(id))
        .filter((row): row is NonNullable<typeof row> => Boolean(row))
        .map((row) => deleted("tasks", row.id, { ...row, user_id: ctx.workspaceId }))
        // Undo goes newest first: the deepest rows are noted first, the task itself last.
        .reverse();
      await deleteTask(ops(ctx), task.id, removed);
      return {
        output: { deleted: removed },
        records,
        summary: ctx.t("deleted_task", { title: quoted(task.title) }),
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard"],
  }),

  defineTool({
    name: "complete_milestone",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "confirm",
    description:
      "Complete a milestone, only when the user explicitly asks for it and all its tasks are done (and it has at least one). The user confirms it first. Never call it on your own initiative.",
    input: z.object({ milestoneId: uuid }),
    describe: (_input, t) => t("complete_milestone", { title: "" }),
    async prepare(ctx, input) {
      const milestone = await mustFind(
        ctx.db
          .from("milestones")
          .select("id, title, status")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.milestoneId)
          .maybeSingle(),
      );
      const tasks = await milestoneTasks(ctx, milestone.id);
      if (milestone.status === "completed") throw new ToolError("alreadyCompleted");
      if (tasks.length === 0) throw new ToolError("milestoneHasNoTasks");
      const open = tasks.filter((task) => task.status !== "done").length;
      if (open > 0) throw new ToolError("milestoneNotReady", `${open} tasks are still open.`);
      return {
        summary: ctx.t("complete_milestone", { title: quoted(milestone.title) }),
        href: hrefs.milestone(milestone.id),
      };
    },
    async execute(ctx, input) {
      const before = await mustFind(
        ctx.db
          .from("milestones")
          .select("id, status")
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.milestoneId)
          .maybeSingle(),
      );
      const row = await setMilestoneStatus(ops(ctx), input.milestoneId, "completed");
      return {
        output: { milestoneId: row.id, status: row.status },
        records: [updated("milestones", row.id, { status: before.status })],
        summary: ctx.t("completed_milestone", { title: quoted(row.title) }),
        href: hrefs.milestone(row.id),
        awards: [
          {
            reason: "milestone_completed",
            refId: row.id,
            celebrate: { moment: "milestone", subtitle: row.title, reward: row.reward },
          },
        ],
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard", "game"],
  }),

  defineTool({
    name: "assign_tasks",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Give one or more milestone tasks (up to 50) to a person of the company, or take them away (assignee null). The person: a user id from list_people, 'me', '@name' or a name, or a member's e-mail.",
    input: z.object({
      taskIds: z.array(uuid).min(1).max(TASKS_PER_CALL),
      assignee: assignee.nullable(),
    }),
    count: (input) => input.taskIds.length,
    describe: (input, t) => t("assign_tasks", { count: input.taskIds.length, name: "" }),
    async execute(ctx, input) {
      const { data: rows, error } = await ctx.db
        .from("tasks")
        .select("id, milestone_id, title, assignee_id")
        .eq("user_id", ctx.workspaceId)
        .in("id", input.taskIds);
      if (error) throw error;
      if (rows.length !== new Set(input.taskIds).size) throw new ToolError("notFound");
      const people = await resolvePeople(ctx, [input.assignee]);
      const assigneeId = input.assignee === null ? null : (people.get(input.assignee) ?? null);
      const changed = await assignTasks(ops(ctx), {
        ids: rows.map((row) => row.id),
        assigneeId,
        where: "grady",
        me: ctx.userId,
      });
      if (changed.length === 0) {
        throw new ToolError("forbidden", "The user may not change who works on these tasks.");
      }
      const done = new Set(changed);
      const members = assigneeId ? await fetchActiveMembers(ctx.db, ctx.workspaceId) : [];
      const name = members.find((member) => member.userId === assigneeId)?.name ?? "";
      return {
        output: {
          taskIds: changed,
          assigneeId,
          // Tasks of milestones the user only reads stay as they were.
          ...(changed.length < rows.length
            ? { notChanged: rows.filter((row) => !done.has(row.id)).map((row) => row.id) }
            : {}),
        },
        records: rows
          .filter((row) => done.has(row.id))
          .map((row) => updated("tasks", row.id, { assignee_id: row.assignee_id })),
        summary: assigneeId
          ? ctx.t("assigned_tasks", { count: changed.length, name: quoted(name) })
          : ctx.t("unassigned_tasks", { count: changed.length }),
        href: rows.length === 1 || new Set(rows.map((row) => row.milestone_id)).size === 1
          ? hrefs.milestone(rows[0].milestone_id)
          : null,
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard"],
  }),

  defineTool({
    name: "create_week_milestone",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Create the milestone of a week (\"Week 49 (30. 11.–6. 12.)\", target date the Sunday): this week, next week or the week of a given day; optionally copy the unfinished tasks of the previous week's milestone (tree and assignees kept).",
    input: z.object({
      week: z.union([z.enum(["this", "next"]), isoDate]).optional().describe("'this' (default), 'next' or any day of the week"),
      title: title.optional(),
      copyUnfinished: z.boolean().optional().describe("Copy last week's unfinished tasks (default true)."),
    }),
    describe: (_input, t) => t("create_week_milestone", { title: "" }),
    async execute(ctx, input) {
      const { day } = today(ctx);
      const base = weekOf(day);
      const week =
        !input.week || input.week === "this"
          ? base
          : input.week === "next"
            ? weekOf(addDaysIso(base.start, 7))
            : weekOf(input.week);
      const previous =
        input.copyUnfinished === false
          ? null
          : await findWeekMilestone(ops(ctx), ctx.workspaceId, previousWeek(week).start);
      const name =
        input.title ??
        ctx.t("week_title", {
          week: week.week,
          when: `${formatDayMonth(week.start, ctx.settings)}–${formatDayMonth(week.end, ctx.settings)}`,
        });
      const { milestone, taskIds } = await createWeekMilestone(ops(ctx), {
        workspaceId: ctx.workspaceId,
        week,
        title: name,
        position: await nextMilestonePosition(ops(ctx), ctx.workspaceId),
        copyFrom: previous?.id ?? null,
        me: ctx.userId,
        where: "grady",
      });
      return {
        output: { milestoneId: milestone.id, targetDate: week.end, copiedTaskIds: taskIds },
        records: [inserted("milestones", milestone.id), ...taskIds.map((id) => inserted("tasks", id))],
        summary: ctx.t("created_week_milestone", { title: quoted(milestone.title), count: taskIds.length }),
        href: hrefs.milestone(milestone.id),
      };
    },
    undoable: true,
    invalidates: ["milestones", "dashboard"],
  }),

  defineTool({
    name: "share_milestone",
    section: "milestones",
    action: "update",
    kind: "write",
    risk: "confirm",
    description:
      "Share a milestone in this company: with the whole company (target space), a person (target member, their user id from list_people) or a group (target group, its id from list_workers), for reading (viewer) or editing (editor); or take a share away (role none). Only the company's owner or the milestone's author. The user confirms it first.",
    input: z.object({
      milestoneId: uuid,
      target: z.enum(["space", "member", "group"]),
      targetId: uuid.optional(),
      role: z.enum(["viewer", "editor", "none"]),
    }),
    describe: (_input, t) => t("share_milestone", { title: "" }),
    async prepare(ctx, input) {
      const milestone = await readSharable(ctx, input);
      return {
        summary: ctx.t("share_milestone", { title: quoted(milestone.title) }),
        href: hrefs.milestone(milestone.id),
      };
    },
    async execute(ctx, input) {
      const milestone = await readSharable(ctx, input);
      if (input.role === "none") {
        let share: string | null = null;
        if (input.target !== "space") {
          const { data, error } = await ctx.db
            .from("milestone_shares")
            .select("id")
            .eq("milestone_id", milestone.id)
            .eq("target_kind", input.target)
            .eq(input.target === "member" ? "target_user_id" : "group_id", input.targetId!)
            .maybeSingle();
          if (error) throw error;
          if (!data) throw new ToolError("notFound");
          share = data.id;
        }
        const { error } = await ctx.db.rpc("milestone_share_remove", {
          _milestone: milestone.id,
          ...(share ? { _share: share } : {}),
        });
        if (error) throw error;
        ctx.track("milestone_share_removed", { target: input.target });
      } else {
        const { error } = await ctx.db.rpc("milestone_share_set", {
          _milestone: milestone.id,
          _target_kind: input.target,
          _target: (input.target === "space" ? null : input.targetId) as unknown as string,
          _role: input.role,
        });
        if (error) throw error;
        ctx.track("milestone_shared", { target: input.target, role: input.role, change: false });
      }
      return {
        output: { milestoneId: milestone.id, target: input.target, role: input.role },
        summary: ctx.t("shared_milestone", { title: quoted(milestone.title) }),
        href: hrefs.milestone(milestone.id),
      };
    },
    // Whoever it was shared with may already have it open; taking it back is the dialog's own step.
    undoable: false,
    invalidates: ["milestones"],
  }),

  defineTool({
    name: "list_assigned_tasks",
    section: "tasks",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "List milestone tasks given to a person across all milestones of this company: the user's own (person left out or 'me') or someone else's (a user id from list_people, '@name', a name or an e-mail), open by default, with their milestone, description and due date. 25 at a time; use offset for more.",
    input: z.object({
      person: assignee.optional(),
      status: z.enum(["open", "done", "all"]).optional(),
      offset: z.number().int().min(0).max(5000).optional(),
    }),
    describe: (_input, t) => t("list_assigned_tasks"),
    async execute(ctx, input) {
      const people = await resolvePeople(ctx, [input.person]);
      const who = input.person ? (people.get(input.person) ?? null) : ctx.userId;
      if (!who) throw new ToolError("invalid", "Name a person.");
      let query = ctx.db
        .from("tasks")
        .select(
          "id, milestone_id, parent_task_id, title, description, status, due_date, assignee_id, created_via, milestones!inner(title, status)",
          { count: "exact" },
        )
        .eq("user_id", ctx.workspaceId)
        .eq("assignee_id", who)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at");
      const status = input.status ?? "open";
      if (status === "open") query = query.neq("status", "done");
      if (status === "done") query = query.eq("status", "done");
      const offset = input.offset ?? 0;
      const { data, error, count } = await query.range(offset, offset + READ_LIMIT - 1);
      if (error) throw error;
      const extras = await taskExtras(ctx.db, "milestone", data.map((task) => task.id));
      return {
        output: {
          assigneeId: who,
          tasks: data.map(({ milestones, created_via, ...task }) => ({
            ...task,
            milestone: milestones?.title ?? null,
            createdVia: created_via,
            ...extras.get(task.id),
          })),
          total: count ?? data.length,
          offset,
        },
      };
    },
    undoable: false,
    invalidates: [],
  }),
];

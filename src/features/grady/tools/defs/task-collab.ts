import { z } from "zod";
import { mentionToken } from "@/features/chat/logic";
import { plainComment } from "@/features/task-collab/comment-text";
import { taskFileType } from "@/features/task-collab/files";
import { linkKind } from "@/features/task-collab/links";
import {
  addComment,
  addFile,
  addLink,
  deleteComment,
  removeDependency,
  resolveComment,
  setDependency,
  TaskCollabError,
} from "@/features/task-collab/ops";
import { taskPath } from "@/features/task-collab/notify-logic";
import {
  ATTACHMENT_COLUMNS,
  COMMENT_COLUMNS,
  COMMENT_MAX,
  LINK_COLUMNS,
  originOf,
  type RelayKind,
  type TaskAttachment,
  type TaskComment,
  type TaskKind,
  type TaskLink,
  type TaskRef,
} from "@/features/task-collab/types";
import { fetchActiveMembers } from "@/features/account/active-members-data";
import { contentMatchesType, SNIFF_BYTES } from "@/features/chat/server/file-check";
import { readRow } from "../records";
import { defineTool, ToolError, type AnyTool, type ToolContext } from "../types";
import { resolvePeople } from "./milestones";
import { inserted, ops, quoted, uuid } from "./shared";

/**
 * Comments, files, links and relays of every kind of task (34.2), for Grady
 * and connected apps: the same writes as the screens (ops.ts of the layer),
 * with the user's own client, so the task's own rules decide who may.
 */

const taskKind = z
  .enum(["milestone", "crm", "owner"])
  .describe(
    "The kind of task: milestone (a task of a milestone), crm (a sales task) or owner (a task the owner gave a worker).",
  );
const relayKind = z.enum(["milestone", "crm"]);

/**
 * The space, title and assignee of a task the user sees in the active
 * company, or notFound. A task of another company the account works in is
 * out of reach here too: Grady acts in the active space and a connected app
 * only in the company it was allowed and switched to.
 */
async function findTask(
  ctx: ToolContext,
  task: TaskRef,
): Promise<{ space: string; title: string; assignee: string | null; milestoneId: string | null }> {
  if (task.kind === "milestone") {
    const { data, error } = await ctx.db
      .from("tasks")
      .select("id, user_id, title, assignee_id, milestone_id")
      .eq("user_id", ctx.workspaceId)
      .eq("id", task.id)
      .maybeSingle();
    if (error && error.code !== "22P02") throw error;
    if (!data) throw new ToolError("notFound");
    return {
      space: data.user_id,
      title: data.title,
      assignee: data.assignee_id,
      milestoneId: data.milestone_id,
    };
  }
  if (task.kind === "crm") {
    const { data, error } = await ctx.db
      .from("crm_tasks")
      .select("id, user_id, title, assignee_id")
      .eq("user_id", ctx.workspaceId)
      .eq("id", task.id)
      .maybeSingle();
    if (error && error.code !== "22P02") throw error;
    if (!data) throw new ToolError("notFound");
    return {
      space: data.user_id,
      title: data.title,
      assignee: data.assignee_id,
      milestoneId: null,
    };
  }
  const { data, error } = await ctx.db
    .from("worker_tasks")
    .select("id, owner_id, title, workers(user_id)")
    .eq("owner_id", ctx.workspaceId)
    .eq("id", task.id)
    .maybeSingle();
  if (error && error.code !== "22P02") throw error;
  if (!data) throw new ToolError("notFound");
  const worker = data.workers as { user_id: string | null } | null;
  return {
    space: data.owner_id,
    title: data.title,
    assignee: worker?.user_id ?? null,
    milestoneId: null,
  };
}

function hrefOf(task: TaskRef, milestoneId: string | null): string {
  return milestoneId && task.kind === "milestone"
    ? `/app/milniky/${milestoneId}?task=${task.id}`
    : taskPath(task.kind, task.id);
}

/** A layer error as the tool's error the model understands. */
function toolErrorOf(error: unknown): never {
  if (error instanceof ToolError) throw error;
  if (error instanceof TaskCollabError) {
    const messages: Partial<Record<TaskCollabError["code"], string>> = {
      notHttps: "Only https:// addresses can be added.",
      invalidLink: "That is no web address.",
      fileType: "This kind of file can not be attached.",
      fileSize: "The file is larger than 25 MB.",
      cycle: "The blocker already waits for that task (directly or through others).",
      space: "Both tasks must be in the same company.",
      forbidden: "The user may not change this.",
      notFound: "No such task, comment or relay the user can reach.",
      readOnly: "The company is read-only.",
    };
    throw new ToolError(error.code, messages[error.code]);
  }
  throw error;
}

/** Names of people in the active company, by account id. */
async function peopleNames(ctx: ToolContext): Promise<Map<string, string>> {
  const members = await fetchActiveMembers(ctx.db, ctx.workspaceId).catch(() => []);
  return new Map(members.map((member) => [member.userId, member.name]));
}

function commentOut(comment: TaskComment, names: Map<string, string>) {
  return {
    id: comment.id,
    author: comment.author_id
      ? { id: comment.author_id, name: names.get(comment.author_id) ?? null }
      : null,
    text: comment.deleted_at
      ? null
      : plainComment(
          comment.body,
          (id) => names.get(id) ?? "someone",
          (record) => `${record.kind}:${record.id}`,
        ),
    needsWork: comment.needs_action,
    resolved: comment.needs_action ? Boolean(comment.resolved_at) : null,
    createdAt: comment.created_at,
    edited: Boolean(comment.edited_at),
    deleted: Boolean(comment.deleted_at),
    createdVia: originOf(comment.via),
  };
}

function linkOut(link: TaskLink) {
  return {
    id: link.id,
    url: link.url,
    title: link.title,
    kind: linkKind(link.url),
    commentId: link.comment_id,
  };
}
function fileOut(file: TaskAttachment) {
  return {
    id: file.id,
    name: file.name,
    type: file.mime,
    sizeBytes: file.size_bytes,
    commentId: file.comment_id,
  };
}

/** The mentions of a comment: "@Jana" in the text and the people named, as tokens. */
async function withMentions(ctx: ToolContext, text: string, refs: readonly string[]) {
  if (!refs.length) return { body: text, people: [] as string[] };
  const resolved = await resolvePeople(ctx, refs);
  const names = await peopleNames(ctx);
  let body = text;
  const people: string[] = [];
  for (const ref of refs) {
    const id = resolved.get(ref);
    if (!id || people.includes(id)) continue;
    people.push(id);
    const name = names.get(id);
    const token = mentionToken(id);
    const pattern = name
      ? new RegExp(`@${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i")
      : null;
    body = pattern && pattern.test(body) ? body.replace(pattern, token) : `${token} ${body}`;
  }
  return { body, people };
}

/** Whether the bytes of a file are what its type says, where the type has a known signature. */
export function bytesFitType(mime: string, bytes: Uint8Array): boolean {
  if (/^(video|audio)\//.test(mime) || mime === "image/heic" || mime === "image/heif") return true;
  return contentMatchesType(mime, bytes.subarray(0, SNIFF_BYTES));
}

const commentInput = z.object({
  taskKind,
  taskId: uuid,
});

export const taskCollabTools: readonly AnyTool[] = [
  defineTool({
    name: "list_task_comments",
    section: "tasks",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "Read the comments of a task of any kind (oldest first, at most 100): who wrote what and when, which ask for work and whether that is resolved, and its files and links. Mentions read as @name.",
    input: commentInput,
    describe: (_input, t) => t("list_task_comments"),
    async execute(ctx, input) {
      const task = await findTask(ctx, { kind: input.taskKind, id: input.taskId });
      const [comments, links, files, names] = await Promise.all([
        ctx.db
          .from("task_comments")
          .select(COMMENT_COLUMNS)
          .eq("task_kind", input.taskKind)
          .eq("task_id", input.taskId)
          .order("created_at")
          .limit(100),
        ctx.db
          .from("task_links")
          .select(LINK_COLUMNS)
          .eq("task_kind", input.taskKind)
          .eq("task_id", input.taskId)
          .limit(100),
        ctx.db
          .from("task_attachments")
          .select(ATTACHMENT_COLUMNS)
          .eq("task_kind", input.taskKind)
          .eq("task_id", input.taskId)
          .limit(100),
        peopleNames(ctx),
      ]);
      if (comments.error) throw comments.error;
      return {
        output: {
          task: {
            kind: input.taskKind,
            id: input.taskId,
            title: task.title,
            assigneeId: task.assignee,
          },
          comments: ((comments.data ?? []) as TaskComment[]).map((comment) =>
            commentOut(comment, names),
          ),
          links: ((links.data ?? []) as TaskLink[]).map(linkOut),
          files: ((files.data ?? []) as TaskAttachment[]).map(fileOut),
        },
        href: hrefOf({ kind: input.taskKind, id: input.taskId }, task.milestoneId),
      };
    },
    undoable: false,
    invalidates: [],
  }),

  defineTool({
    name: "add_task_comment",
    section: "tasks",
    action: "view",
    kind: "write",
    risk: "instant",
    description:
      "Write a comment on a task of any kind, only when the user asks for it. `mentions` names colleagues (a user id from list_people, '@name', a name or an e-mail) who get a notification; only people who see the task are told. `needsWork` true = a comment the assignee must work on and tick resolved (the task then waits for it before it is done). Simple formatting: **bold**, '- ' bullets, links.",
    input: commentInput.extend({
      text: z.string().trim().min(1).max(COMMENT_MAX),
      mentions: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
      needsWork: z.boolean().optional(),
    }),
    describe: (_input, t) => t("add_task_comment", { title: "" }),
    async execute(ctx, input) {
      const ref = { kind: input.taskKind, id: input.taskId } as const;
      const task = await findTask(ctx, ref);
      const { body, people } = await withMentions(ctx, input.text, input.mentions ?? []);
      let comment: TaskComment;
      try {
        comment = await addComment(ops(ctx), {
          task: ref,
          body,
          needsAction: input.needsWork,
          via: ctx.via,
        });
      } catch (error) {
        toolErrorOf(error);
      }
      let unseen: string[] = [];
      if (people.length) {
        const { data } = await ctx.db.rpc("task_viewers", { _kind: ref.kind, _id: ref.id });
        const viewers = new Set((data ?? []) as string[]);
        unseen = people.filter((id) => !viewers.has(id));
      }
      return {
        output: {
          commentId: comment.id,
          mentioned: people.filter((id) => !unseen.includes(id)),
          ...(unseen.length ? { notToldNoAccess: unseen } : {}),
        },
        records: [{ table: "task_comments", match: { id: comment.id }, op: "insert" }],
        summary: ctx.t("added_task_comment", { title: quoted(task.title) }),
        href: hrefOf(ref, task.milestoneId),
      };
    },
    undoable: true,
    async undo(ctx, records) {
      for (const record of records) {
        const row = await readRow(ctx.db, "task_comments", record.match, [
          "id",
          "task_kind",
          "deleted_at",
        ]);
        if (!row || row.deleted_at) continue;
        try {
          await deleteComment(ops(ctx), {
            id: String(record.match.id),
            kind: row.task_kind as TaskKind,
          });
        } catch {
          return { ok: false, reason: "failed" };
        }
      }
      return { ok: true };
    },
    invalidates: ["milestones", "crmTasks", "dashboard"],
  }),

  defineTool({
    name: "resolve_task_comment",
    section: "tasks",
    action: "view",
    kind: "write",
    risk: "instant",
    description:
      "Mark a comment that asks for work as resolved (resolved false = open again). Whoever works on the task, the comment's author or someone who edits the task may.",
    input: z.object({ commentId: uuid, resolved: z.boolean().optional() }),
    describe: (input, t) =>
      t(input.resolved === false ? "reopen_task_comment" : "resolve_task_comment"),
    async execute(ctx, input) {
      const { data: comment, error } = await ctx.db
        .from("task_comments")
        .select(COMMENT_COLUMNS)
        .eq("space_id", ctx.workspaceId)
        .eq("id", input.commentId)
        .maybeSingle();
      if (error && error.code !== "22P02") throw error;
      if (!comment) throw new ToolError("notFound");
      const row = comment as TaskComment;
      if (!row.needs_action) throw new ToolError("notToWorkOn", "That comment asks for no work.");
      const resolved = input.resolved ?? true;
      const wasResolved = Boolean(row.resolved_at);
      try {
        await resolveComment(ops(ctx), { id: row.id, kind: row.task_kind, resolved });
      } catch (cause) {
        toolErrorOf(cause);
      }
      return {
        output: { commentId: row.id, resolved },
        records: [
          {
            table: "task_comments",
            match: { id: row.id },
            op: "update",
            before: { resolved: wasResolved },
          },
        ],
        summary: ctx.t(resolved ? "resolved_task_comment" : "reopened_task_comment"),
        href: hrefOf({ kind: row.task_kind, id: row.task_id }, null),
      };
    },
    undoable: true,
    async undo(ctx, records) {
      for (const record of records) {
        const row = await readRow(ctx.db, "task_comments", record.match, ["id", "task_kind"]);
        if (!row) return { ok: false, reason: "gone" };
        try {
          await resolveComment(ops(ctx), {
            id: String(record.match.id),
            kind: row.task_kind as TaskKind,
            resolved: Boolean(record.before?.resolved),
          });
        } catch {
          return { ok: false, reason: "failed" };
        }
      }
      return { ok: true };
    },
    invalidates: ["milestones", "crmTasks"],
  }),

  defineTool({
    name: "list_my_comments_to_work_on",
    section: "tasks",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "What waits for the user to work on: open comments that ask for work on tasks given to the user in this company (all kinds), oldest first, with the task, who wrote it and the text.",
    input: z.object({}),
    describe: (_input, t) => t("list_my_comments_to_work_on"),
    async execute(ctx) {
      const { data, error } = await ctx.db
        .from("task_comments")
        .select(COMMENT_COLUMNS)
        .eq("space_id", ctx.workspaceId)
        .eq("needs_action", true)
        .is("resolved_at", null)
        .is("deleted_at", null)
        .order("created_at")
        .limit(200);
      if (error) throw error;
      const comments = (data ?? []) as TaskComment[];
      const byKind = (kind: TaskKind) => [
        ...new Set(comments.filter((c) => c.task_kind === kind).map((c) => c.task_id)),
      ];
      const [milestone, crm, owner] = await Promise.all([
        byKind("milestone").length
          ? ctx.db
              .from("tasks")
              .select("id, title, assignee_id, milestone_id")
              .in("id", byKind("milestone"))
          : Promise.resolve({
              data: [] as {
                id: string;
                title: string;
                assignee_id: string | null;
                milestone_id: string;
              }[],
            }),
        byKind("crm").length
          ? ctx.db.from("crm_tasks").select("id, title, assignee_id").in("id", byKind("crm"))
          : Promise.resolve({
              data: [] as { id: string; title: string; assignee_id: string | null }[],
            }),
        byKind("owner").length
          ? ctx.db
              .from("worker_tasks")
              .select("id, title, workers(user_id)")
              .in("id", byKind("owner"))
          : Promise.resolve({ data: [] }),
      ]);
      const mine = new Map<string, { title: string; milestoneId: string | null }>();
      for (const row of milestone.data ?? []) {
        if (row.assignee_id === ctx.userId)
          mine.set(`milestone:${row.id}`, { title: row.title, milestoneId: row.milestone_id });
      }
      for (const row of crm.data ?? []) {
        if (row.assignee_id === ctx.userId)
          mine.set(`crm:${row.id}`, { title: row.title, milestoneId: null });
      }
      for (const row of (owner.data ?? []) as {
        id: string;
        title: string;
        workers: { user_id: string | null } | null;
      }[]) {
        if (row.workers?.user_id === ctx.userId)
          mine.set(`owner:${row.id}`, { title: row.title, milestoneId: null });
      }
      const names = await peopleNames(ctx);
      const items = comments.flatMap((comment) => {
        const task = mine.get(`${comment.task_kind}:${comment.task_id}`);
        return task
          ? [
              {
                task: {
                  kind: comment.task_kind,
                  id: comment.task_id,
                  title: task.title,
                  href: hrefOf({ kind: comment.task_kind, id: comment.task_id }, task.milestoneId),
                },
                comment: commentOut(comment, names),
              },
            ]
          : [];
      });
      return { output: { items: items.slice(0, 50), total: items.length } };
    },
    undoable: false,
    invalidates: [],
  }),

  defineTool({
    name: "add_task_link",
    section: "tasks",
    action: "view",
    kind: "write",
    risk: "instant",
    description:
      "Add a link to a task of any kind (Google Drive / Docs, YouTube, Figma, Canva, Dropbox or any https page) with an optional title. Gradus never downloads what it points at. Only https.",
    input: commentInput.extend({
      url: z.string().trim().min(8).max(2000),
      title: z.string().trim().max(200).optional(),
    }),
    describe: (input, t) => t("add_task_link", { title: quoted(input.title || input.url) }),
    async execute(ctx, input) {
      const ref = { kind: input.taskKind, id: input.taskId } as const;
      const task = await findTask(ctx, ref);
      let link: TaskLink;
      try {
        link = await addLink(ops(ctx), {
          task: ref,
          url: input.url,
          title: input.title ?? null,
          how: ctx.via === "mcp" ? "mcp" : "grady",
        });
      } catch (error) {
        toolErrorOf(error);
      }
      return {
        output: { linkId: link.id, kind: linkKind(link.url), url: link.url },
        records: [inserted("task_links", link.id)],
        summary: ctx.t("added_task_link", { title: quoted(task.title) }),
        href: hrefOf(ref, task.milestoneId),
      };
    },
    undoable: true,
    invalidates: ["milestones", "crmTasks"],
  }),

  defineTool({
    name: "add_task_attachment",
    section: "tasks",
    action: "view",
    kind: "write",
    risk: "instant",
    description:
      "Attach a file to a task of any kind: its name and either `text` (a text file) or `base64` (any allowed file: pictures, PDF, office files, video; at most 5 MB through this call, 25 MB in the app). For a file that lives elsewhere add_task_link is better.",
    input: commentInput.extend({
      fileName: z.string().trim().min(1).max(200),
      text: z.string().max(1_000_000).optional(),
      base64: z.string().max(7_000_000).optional(),
      mimeType: z.string().trim().max(120).optional(),
    }),
    describe: (input, t) => t("add_task_attachment", { title: quoted(input.fileName) }),
    async execute(ctx, input) {
      if (!input.text && !input.base64)
        throw new ToolError("invalid", "Give the file as text or base64.");
      const ref = { kind: input.taskKind, id: input.taskId } as const;
      const task = await findTask(ctx, ref);
      const bytes = input.base64
        ? Uint8Array.from(Buffer.from(input.base64, "base64"))
        : new TextEncoder().encode(input.text ?? "");
      const type =
        input.mimeType ?? (input.text !== undefined ? "text/plain" : "application/octet-stream");
      const mime = taskFileType({ name: input.fileName, type });
      if (!mime) throw new ToolError("fileType", "This kind of file can not be attached.");
      // The declared type is the model's claim; the bytes decide (videos,
      // sound and HEIC have no signature check and go by their name).
      if (!bytesFitType(mime, bytes)) {
        throw new ToolError("fileType", "The file's content does not match its type.");
      }
      let file: TaskAttachment;
      try {
        file = await addFile(ops(ctx), {
          task: ref,
          space: task.space,
          file: new Blob([bytes], { type: mime }),
          name: input.fileName,
          type: mime,
          how: ctx.via === "mcp" ? "mcp" : "grady",
        });
      } catch (error) {
        toolErrorOf(error);
      }
      return {
        output: { fileId: file.id, name: file.name, sizeBytes: file.size_bytes },
        records: [inserted("task_attachments", file.id)],
        summary: ctx.t("added_task_attachment", { title: quoted(file.name) }),
        href: hrefOf(ref, task.milestoneId),
      };
    },
    undoable: true,
    invalidates: ["milestones", "crmTasks"],
  }),

  defineTool({
    name: "list_task_attachments",
    section: "tasks",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "List the files and links of a task of any kind (also those of its comments): names, types, sizes, addresses. A file opens in the app (the link of the task).",
    input: commentInput,
    describe: (_input, t) => t("list_task_attachments"),
    async execute(ctx, input) {
      const task = await findTask(ctx, { kind: input.taskKind, id: input.taskId });
      const [links, files] = await Promise.all([
        ctx.db
          .from("task_links")
          .select(LINK_COLUMNS)
          .eq("task_kind", input.taskKind)
          .eq("task_id", input.taskId)
          .limit(100),
        ctx.db
          .from("task_attachments")
          .select(ATTACHMENT_COLUMNS)
          .eq("task_kind", input.taskKind)
          .eq("task_id", input.taskId)
          .limit(100),
      ]);
      if (links.error) throw links.error;
      if (files.error) throw files.error;
      return {
        output: {
          links: ((links.data ?? []) as TaskLink[]).map(linkOut),
          files: ((files.data ?? []) as TaskAttachment[]).map(fileOut),
        },
        href: hrefOf({ kind: input.taskKind, id: input.taskId }, task.milestoneId),
      };
    },
    undoable: false,
    invalidates: [],
  }),

  defineTool({
    name: "set_task_dependency",
    section: "tasks",
    action: "view",
    kind: "write",
    risk: "instant",
    description:
      "Relay two tasks (milestone or sales tasks of this company, also across milestones): the blocked task waits until the blocker is done, then whoever works on it hears they can start. No cycles. The user must be able to change one of the two tasks.",
    input: z.object({
      blockerKind: relayKind,
      blockerId: uuid,
      blockedKind: relayKind,
      blockedId: uuid,
    }),
    describe: (_input, t) => t("set_task_dependency"),
    async execute(ctx, input) {
      const blocker = await findTask(ctx, { kind: input.blockerKind, id: input.blockerId });
      const blocked = await findTask(ctx, { kind: input.blockedKind, id: input.blockedId });
      let id: string;
      try {
        id = await setDependency(ops(ctx), {
          blocker: { kind: input.blockerKind, id: input.blockerId },
          blocked: { kind: input.blockedKind, id: input.blockedId },
        });
      } catch (error) {
        toolErrorOf(error);
      }
      return {
        output: { dependencyId: id },
        records: [{ table: "task_dependencies", match: { id }, op: "insert" }],
        summary: ctx.t("set_task_dependency_done", {
          title: quoted(blocked.title),
          name: quoted(blocker.title),
        }),
        href: hrefOf({ kind: input.blockedKind, id: input.blockedId }, blocked.milestoneId),
      };
    },
    undoable: true,
    async undo(ctx, records) {
      for (const record of records) {
        try {
          await removeDependency(ops(ctx), String(record.match.id));
        } catch {
          return { ok: false, reason: "failed" };
        }
      }
      return { ok: true };
    },
    invalidates: ["milestones", "crmTasks", "dashboard"],
  }),

  defineTool({
    name: "clear_task_dependency",
    section: "tasks",
    action: "view",
    kind: "write",
    risk: "instant",
    description:
      "Cancel a relay between two tasks: by its dependencyId, or by the two tasks. The blocked task no longer waits.",
    input: z.object({
      dependencyId: uuid.optional(),
      blockerKind: relayKind.optional(),
      blockerId: uuid.optional(),
      blockedKind: relayKind.optional(),
      blockedId: uuid.optional(),
    }),
    describe: (_input, t) => t("clear_task_dependency"),
    async execute(ctx, input) {
      let query = ctx.db
        .from("task_dependencies")
        .select("id, blocker_kind, blocker_id, blocked_kind, blocked_id")
        .eq("space_id", ctx.workspaceId);
      if (input.dependencyId) query = query.eq("id", input.dependencyId);
      else if (input.blockerKind && input.blockerId && input.blockedKind && input.blockedId) {
        query = query
          .eq("blocker_kind", input.blockerKind)
          .eq("blocker_id", input.blockerId)
          .eq("blocked_kind", input.blockedKind)
          .eq("blocked_id", input.blockedId);
      } else {
        throw new ToolError("invalid", "Give the dependencyId or both tasks.");
      }
      const { data, error } = await query.maybeSingle();
      if (error && error.code !== "22P02") throw error;
      if (!data) throw new ToolError("notFound");
      try {
        const removed = await removeDependency(ops(ctx), data.id);
        if (!removed) throw new ToolError("notFound");
      } catch (cause) {
        toolErrorOf(cause);
      }
      return {
        output: { removed: true },
        records: [
          {
            table: "task_dependencies",
            match: { id: data.id },
            op: "delete",
            row: {
              blocker_kind: data.blocker_kind,
              blocker_id: data.blocker_id,
              blocked_kind: data.blocked_kind,
              blocked_id: data.blocked_id,
            },
          },
        ],
        summary: ctx.t("cleared_task_dependency"),
      };
    },
    undoable: true,
    async undo(ctx, records) {
      for (const record of records) {
        const row = record.row ?? {};
        try {
          await setDependency(ops(ctx), {
            blocker: { kind: row.blocker_kind as RelayKind, id: String(row.blocker_id) },
            blocked: { kind: row.blocked_kind as RelayKind, id: String(row.blocked_id) },
          });
        } catch {
          return { ok: false, reason: "failed" };
        }
      }
      return { ok: true };
    },
    invalidates: ["milestones", "crmTasks", "dashboard"],
  }),
];

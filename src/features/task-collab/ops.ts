import type { Db, OpsEnv } from "@/lib/ops";
import type { TablesInsert } from "@/types/database";
import { mentionsIn, recordsIn } from "./comment-text";
import { previewKind, taskFilePath, taskFileProblem, taskFileType } from "./files";
import { linkKind, normalizeLinkUrl } from "./links";
import {
  ATTACHMENT_COLUMNS,
  COMMENT_COLUMNS,
  COMMENT_MAX,
  LINK_COLUMNS,
  TASK_FILES_BUCKET,
  type Origin,
  type RelayKind,
  type TaskAttachment,
  type TaskComment,
  type TaskKind,
  type TaskLink,
  type TaskRef,
} from "./types";

/**
 * The writes of a task's comments, files, links and relays (34.2), shared by
 * the screens and Grady's tools (the same rules, the same events). Every
 * write goes through the user's own client: row level security decides who
 * may, the database stamps who and when.
 */

export class TaskCollabError extends Error {
  constructor(
    readonly code:
      | "empty"
      | "tooLong"
      | "invalidLink"
      | "notHttps"
      | "fileType"
      | "fileSize"
      | "notFound"
      | "forbidden"
      | "cycle"
      | "space"
      | "readOnly"
      | "failed",
  ) {
    super(code);
    this.name = "TaskCollabError";
  }
}

/** A database error as one of the layer's codes. */
export function collabErrorOf(error: unknown): TaskCollabError {
  if (error instanceof TaskCollabError) return error;
  const message = String((error as { message?: string })?.message ?? error ?? "");
  if (message.includes("dependency_cycle")) return new TaskCollabError("cycle");
  if (message.includes("dependency_space")) return new TaskCollabError("space");
  if (message.includes("read_only")) return new TaskCollabError("readOnly");
  if (
    message.includes("forbidden") ||
    message.includes("row-level security") ||
    message.includes("42501")
  ) {
    return new TaskCollabError("forbidden");
  }
  if (message.includes("not_found") || message.includes("file_missing")) {
    return new TaskCollabError("notFound");
  }
  return new TaskCollabError("failed");
}

type Via = Origin;

export async function addComment(
  env: OpsEnv,
  input: { task: TaskRef; body: string; needsAction?: boolean; via?: Via },
): Promise<TaskComment> {
  const body = input.body.trim();
  if (!body) throw new TaskCollabError("empty");
  if (body.length > COMMENT_MAX) throw new TaskCollabError("tooLong");
  // space_id is stamped by the database from the task.
  const row: Omit<TablesInsert<"task_comments">, "space_id"> = {
    task_kind: input.task.kind,
    task_id: input.task.id,
    body,
    needs_action: Boolean(input.needsAction),
  };
  const { data, error } = await env.db
    .from("task_comments")
    .insert(row as TablesInsert<"task_comments">)
    .select(COMMENT_COLUMNS)
    .single();
  if (error) throw collabErrorOf(error);
  env.track("task_comment_added", {
    kind: input.task.kind,
    mentions: Math.min(mentionsIn(body).length, 10),
    needs_action: Boolean(input.needsAction),
    records: Math.min(recordsIn(body).length, 20),
    via: input.via ?? "app",
  });
  return data as TaskComment;
}

export async function editComment(
  env: OpsEnv,
  input: { id: string; kind: TaskKind; body?: string; needsAction?: boolean },
): Promise<TaskComment> {
  const patch: { body?: string; needs_action?: boolean } = {};
  if (input.body !== undefined) {
    const body = input.body.trim();
    if (!body) throw new TaskCollabError("empty");
    if (body.length > COMMENT_MAX) throw new TaskCollabError("tooLong");
    patch.body = body;
  }
  if (input.needsAction !== undefined) patch.needs_action = input.needsAction;
  const { data, error } = await env.db
    .from("task_comments")
    .update(patch)
    .eq("id", input.id)
    .select(COMMENT_COLUMNS)
    .maybeSingle();
  if (error) throw collabErrorOf(error);
  if (!data) throw new TaskCollabError("notFound");
  if (input.body !== undefined) env.track("task_comment_edited", { kind: input.kind });
  return data as TaskComment;
}

export async function deleteComment(
  env: OpsEnv,
  input: { id: string; kind: TaskKind },
): Promise<void> {
  const { data, error } = await env.db
    .from("task_comments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", input.id)
    .select("id")
    .maybeSingle();
  if (error) throw collabErrorOf(error);
  if (!data) throw new TaskCollabError("notFound");
  env.track("task_comment_deleted", { kind: input.kind });
}

export async function resolveComment(
  env: OpsEnv,
  input: { id: string; kind: TaskKind; resolved: boolean },
): Promise<string | null> {
  const { data, error } = await env.db.rpc("task_comment_resolve", {
    _comment: input.id,
    _resolved: input.resolved,
  });
  if (error) throw collabErrorOf(error);
  env.track("task_comment_resolved", { kind: input.kind, resolved: input.resolved, all: false });
  return (data as string | null) ?? null;
}

/** "The comments are handled": every open one of the task, before it is ticked off. */
export async function resolveAllComments(env: OpsEnv, task: TaskRef): Promise<number> {
  const { data, error } = await env.db.rpc("task_comments_resolve_all", {
    _kind: task.kind,
    _id: task.id,
  });
  if (error) throw collabErrorOf(error);
  if ((data ?? 0) > 0)
    env.track("task_comment_resolved", { kind: task.kind, resolved: true, all: true });
  return data ?? 0;
}

/** Open comments that need work on a task, as the caller sees them. */
export async function openReviewCount(db: Db, task: TaskRef): Promise<number> {
  const { count, error } = await db
    .from("task_comments")
    .select("id", { count: "exact", head: true })
    .eq("task_kind", task.kind)
    .eq("task_id", task.id)
    .eq("needs_action", true)
    .is("resolved_at", null)
    .is("deleted_at", null);
  if (error) throw collabErrorOf(error);
  return count ?? 0;
}

export async function addLink(
  env: OpsEnv,
  input: {
    task: TaskRef;
    url: string;
    title?: string | null;
    commentId?: string | null;
    how: "button" | "paste" | "grady" | "mcp";
  },
): Promise<TaskLink> {
  const normalized = normalizeLinkUrl(input.url);
  if (!normalized.ok) {
    throw new TaskCollabError(normalized.problem === "notHttps" ? "notHttps" : "invalidLink");
  }
  const title = input.title?.trim().slice(0, 200) || null;
  // space_id is stamped by the database from the task.
  const row: Omit<TablesInsert<"task_links">, "space_id"> = {
    task_kind: input.task.kind,
    task_id: input.task.id,
    url: normalized.url,
    title,
    comment_id: input.commentId ?? null,
  };
  const { data, error } = await env.db
    .from("task_links")
    .insert(row as TablesInsert<"task_links">)
    .select(LINK_COLUMNS)
    .single();
  if (error) throw collabErrorOf(error);
  env.track("task_link_added", {
    kind: input.task.kind,
    link_kind: linkKind(normalized.url),
    in_comment: Boolean(input.commentId),
    how: input.how,
  });
  return data as TaskLink;
}

export async function removeLink(
  env: OpsEnv,
  input: { id: string; kind: TaskKind },
): Promise<void> {
  const { data, error } = await env.db.from("task_links").delete().eq("id", input.id).select("id");
  if (error) throw collabErrorOf(error);
  if (!data?.length) throw new TaskCollabError("notFound");
  env.track("task_link_removed", { kind: input.kind });
}

/**
 * A file into the task's folder, then its row. The bucket takes only the
 * types and size the layer allows; a row that fails takes its file back.
 */
export async function addFile(
  env: OpsEnv,
  input: {
    task: TaskRef;
    space: string;
    file: Blob;
    name: string;
    type: string;
    commentId?: string | null;
    how: "button" | "drop" | "paste" | "grady" | "mcp";
  },
): Promise<TaskAttachment> {
  const problem = taskFileProblem({ name: input.name, type: input.type, size: input.file.size });
  if (problem) throw new TaskCollabError(problem === "type" ? "fileType" : "fileSize");
  const mime = taskFileType({ name: input.name, type: input.type })!;
  const id = crypto.randomUUID();
  const path = taskFilePath(input.space, input.task.kind, input.task.id, id, input.name);
  const upload = await env.db.storage
    .from(TASK_FILES_BUCKET)
    .upload(path, input.file, { contentType: mime, upsert: false });
  if (upload.error) throw collabErrorOf(upload.error);
  // space_id is stamped by the database from the task.
  const row: Omit<TablesInsert<"task_attachments">, "space_id"> = {
    id,
    task_kind: input.task.kind,
    task_id: input.task.id,
    path,
    name: input.name.slice(0, 200) || "file",
    mime,
    size_bytes: input.file.size,
    comment_id: input.commentId ?? null,
  };
  const { data, error } = await env.db
    .from("task_attachments")
    .insert(row as TablesInsert<"task_attachments">)
    .select(ATTACHMENT_COLUMNS)
    .single();
  if (error) {
    await env.db.storage.from(TASK_FILES_BUCKET).remove([path]);
    throw collabErrorOf(error);
  }
  env.track("task_file_added", {
    kind: input.task.kind,
    preview: previewKind(mime) ?? "other",
    size_mb: Math.min(25, Math.ceil(input.file.size / (1024 * 1024))),
    in_comment: Boolean(input.commentId),
    how: input.how,
  });
  return data as TaskAttachment;
}

export async function removeFile(
  env: OpsEnv,
  input: { id: string; kind: TaskKind; path: string },
): Promise<void> {
  const { data, error } = await env.db
    .from("task_attachments")
    .delete()
    .eq("id", input.id)
    .select("id");
  if (error) throw collabErrorOf(error);
  if (!data?.length) throw new TaskCollabError("notFound");
  // The object goes too; one left behind is swept by the daily cron.
  await env.db.storage.from(TASK_FILES_BUCKET).remove([input.path]);
  env.track("task_file_removed", { kind: input.kind });
}

export async function setDependency(
  env: OpsEnv,
  input: { blocker: { kind: RelayKind; id: string }; blocked: { kind: RelayKind; id: string } },
): Promise<string> {
  const { data, error } = await env.db.rpc("task_dependency_set", {
    _blocker_kind: input.blocker.kind,
    _blocker: input.blocker.id,
    _blocked_kind: input.blocked.kind,
    _blocked: input.blocked.id,
  });
  if (error) throw collabErrorOf(error);
  env.track("task_dependency_set", {
    blocker_kind: input.blocker.kind,
    blocked_kind: input.blocked.kind,
  });
  return data as string;
}

export async function removeDependency(env: OpsEnv, id: string): Promise<boolean> {
  const { data, error } = await env.db.rpc("task_dependency_remove", { _id: id });
  if (error) throw collabErrorOf(error);
  if (data) env.track("task_dependency_removed", {});
  return Boolean(data);
}

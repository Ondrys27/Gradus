/**
 * The shared layer of every kind of task (34.2): comments, files, links and
 * relays of a task of a milestone (`tasks`), a sales task (`crm_tasks`) and a
 * task the owner gave a worker (`worker_tasks`), addressed by kind + id.
 */

export const TASK_KINDS = ["milestone", "crm", "owner"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];
/** Relays connect tasks of milestones and sales tasks. */
export const RELAY_KINDS = ["milestone", "crm"] as const;
export type RelayKind = (typeof RELAY_KINDS)[number];

export type TaskRef = { kind: TaskKind; id: string };

export function isTaskKind(value: unknown): value is TaskKind {
  return typeof value === "string" && (TASK_KINDS as readonly string[]).includes(value);
}
export function isRelayKind(value: unknown): value is RelayKind {
  return typeof value === "string" && (RELAY_KINDS as readonly string[]).includes(value);
}

/** Where a record came from (created_via, a comment's via). */
export const ORIGINS = ["app", "grady", "mcp"] as const;
export type Origin = (typeof ORIGINS)[number];
export function originOf(value: unknown): Origin {
  return value === "grady" || value === "mcp" ? value : "app";
}

export const COMMENT_MAX = 4000;
export const LINK_TITLE_MAX = 200;
export const LINK_URL_MAX = 2000;
export const TASK_FILES_BUCKET = "task-files";
export const TASK_FILE_MAX_BYTES = 25 * 1024 * 1024;
/** Files one step adds at most (a drop of a whole folder is cut here). */
export const TASK_FILES_PER_ADD = 10;

export type TaskComment = {
  id: string;
  task_kind: TaskKind;
  task_id: string;
  author_id: string | null;
  body: string;
  mentions: string[];
  needs_action: boolean;
  resolved_at: string | null;
  resolved_by: string | null;
  via: Origin;
  via_client: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
};

export const COMMENT_COLUMNS =
  "id, task_kind, task_id, author_id, body, mentions, needs_action, resolved_at, resolved_by, via, via_client, created_at, edited_at, deleted_at";

export type TaskLink = {
  id: string;
  task_kind: TaskKind;
  task_id: string;
  comment_id: string | null;
  url: string;
  title: string | null;
  link_kind: string;
  created_by: string | null;
  via: Origin;
  created_at: string;
};
export const LINK_COLUMNS =
  "id, task_kind, task_id, comment_id, url, title, link_kind, created_by, via, created_at";

export type TaskAttachment = {
  id: string;
  task_kind: TaskKind;
  task_id: string;
  comment_id: string | null;
  path: string;
  name: string;
  mime: string;
  size_bytes: number;
  created_by: string | null;
  via: Origin;
  created_at: string;
};
export const ATTACHMENT_COLUMNS =
  "id, task_kind, task_id, comment_id, path, name, mime, size_bytes, created_by, via, created_at";

export type TaskDependency = {
  id: string;
  blocker_kind: RelayKind;
  blocker_id: string;
  blocked_kind: RelayKind;
  blocked_id: string;
  created_at: string;
};
export const DEPENDENCY_COLUMNS =
  "id, blocker_kind, blocker_id, blocked_kind, blocked_id, created_at";

/** What a list shows next to a task (task_badges()). */
export type TaskBadge = {
  comments: number;
  unread: number;
  openReviews: number;
  files: number;
  links: number;
  blockersOpen: number;
  blocker: { kind: RelayKind; id: string; title: string | null; assignee: string | null } | null;
};

export const EMPTY_BADGE: TaskBadge = {
  comments: 0,
  unread: 0,
  openReviews: 0,
  files: 0,
  links: 0,
  blockersOpen: 0,
  blocker: null,
};

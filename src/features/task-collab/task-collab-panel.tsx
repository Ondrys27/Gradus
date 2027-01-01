"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  ExternalLinkIcon,
  FileIcon,
  FileTextIcon,
  CirclePlayIcon,
  FilmIcon,
  HardDriveIcon,
  PenToolIcon,
  BoxIcon,
  GlobeIcon,
  LinkIcon,
  LoaderCircleIcon,
  LockIcon,
  LockOpenIcon,
  PaletteIcon,
  PaperclipIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { useActiveMembers } from "@/features/account/active-members";
import { useSession } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { formatFileSize } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { CommentComposer, CommentItem, useThreadNames } from "./comment-thread";
import { previewKind, TASK_FILE_ACCEPT, taskFileProblem } from "./files";
import { linkKind, linkLabel, normalizeLinkUrl, pastedLink, type LinkKind } from "./links";
import { collabErrorOf } from "./ops";
import {
  taskFileUrl,
  useAddComment,
  useAddFile,
  useAddLink,
  useDeleteComment,
  useEditComment,
  useMarkSeen,
  useRelayCandidates,
  useRemoveDependency,
  useRemoveFile,
  useRemoveLink,
  useResolveComment,
  useSetDependency,
  useTaskThread,
  useTaskViewers,
  type RelayTask,
} from "./queries";
import {
  isRelayKind,
  TASK_FILES_PER_ADD,
  type TaskAttachment,
  type TaskComment,
  type TaskLink,
  type TaskRef,
} from "./types";

/**
 * Everything around a task beyond its own fields (34.2), the same in every
 * detail of a task: "waits for" and "when done, opens" (relays of milestone
 * and sales tasks), files and links (button, drop, paste), and the thread.
 * Who may change the task decides the relays; whoever sees it comments and
 * adds files and links; row level security has the last word.
 */
export function TaskCollabPanel({
  task,
  space,
  assigneeId,
  canEdit,
  className,
}: {
  task: TaskRef;
  /** The task's space: files go into its folder. */
  space: string;
  /** Who works on the task: they resolve comments to work on. */
  assigneeId: string | null;
  /** The account changes the task (relays, resolving anyone's comment). */
  canEdit: boolean;
  className?: string;
}) {
  const t = useTranslations("taskCollab");
  const thread = useTaskThread(task);
  const viewers = useTaskViewers(task);
  const workspace = useWorkspace();
  const writable = !workspace.readOnly;
  const comments = thread.data?.comments ?? [];
  useMarkSeen(task, comments.length);
  const addFile = useAddFile(task, space);
  const addLink = useAddLink(task);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function addFiles(
    list: File[],
    how: "button" | "drop" | "paste",
    commentId?: string | null,
  ) {
    setProblem(null);
    for (const file of list.slice(0, TASK_FILES_PER_ADD)) {
      const issue = taskFileProblem(file);
      if (issue) {
        setProblem(
          t(issue === "type" ? "files.errors.type" : "files.errors.size", { name: file.name }),
        );
        continue;
      }
      try {
        await addFile.mutateAsync({ file, commentId, how });
      } catch (cause) {
        setProblem(t(`errors.${collabErrorOf(cause).code}`));
      }
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!writable || !event.dataTransfer.files.length) return;
    event.preventDefault();
    setDragging(false);
    void addFiles([...event.dataTransfer.files], "drop");
  }

  return (
    <div
      className={cn("relative flex flex-col gap-5", className)}
      data-testid="task-collab-panel"
      onDragOver={(event) => {
        if (!writable || ![...event.dataTransfer.types].includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      onDrop={onDrop}
    >
      {dragging && (
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-2 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-violet bg-canvas/80 text-sm font-medium text-ink"
        >
          {t("files.dropHere")}
        </div>
      )}

      {isRelayKind(task.kind) && (
        <RelaySection task={task} canEdit={canEdit && writable} relays={thread.data} />
      )}

      <AttachmentsSection
        task={task}
        files={(thread.data?.files ?? []).filter((file) => !file.comment_id)}
        links={(thread.data?.links ?? []).filter((link) => !link.comment_id)}
        writable={writable}
        busy={addFile.isPending}
        onFiles={(list, how) => void addFiles(list, how)}
        onLink={async (url, title) => {
          setProblem(null);
          try {
            await addLink.mutateAsync({ url, title, how: "button" });
            return true;
          } catch (cause) {
            setProblem(t(`errors.${collabErrorOf(cause).code}`));
            return false;
          }
        }}
      />

      {problem && <FormAlert>{problem}</FormAlert>}

      <ThreadSection
        task={task}
        assigneeId={assigneeId}
        canEdit={canEdit}
        writable={writable}
        loading={thread.isPending}
        comments={comments}
        files={thread.data?.files ?? []}
        links={thread.data?.links ?? []}
        viewers={viewers.data}
        onCommentFiles={(files, commentId) => addFiles(files, "paste", commentId)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Relays
// ---------------------------------------------------------------------------

function RelaySection({
  task,
  canEdit,
  relays,
}: {
  task: TaskRef;
  canEdit: boolean;
  relays: { blockers: RelayTask[]; unlocks: RelayTask[] } | undefined;
}) {
  const t = useTranslations("taskCollab.relay");
  const members = useActiveMembers();
  const setDependency = useSetDependency(task);
  const remove = useRemoveDependency(task);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blockers = relays?.blockers ?? [];
  const unlocks = relays?.unlocks ?? [];
  if (!canEdit && !blockers.length && !unlocks.length) return null;
  const nameOf = (userId: string | null) =>
    userId ? (members.data?.find((member) => member.userId === userId)?.name ?? null) : null;

  const row = (item: RelayTask, which: "blocker" | "unlock") => {
    const who = nameOf(item.assigneeId);
    const title = item.title ?? t("hidden");
    return (
      <li
        key={item.dependencyId}
        className="flex min-h-11 items-center gap-2 text-sm mouse:min-h-9"
        data-testid={`relay-${which}`}
      >
        {which === "blocker" ? (
          item.done ? (
            <LockOpenIcon aria-hidden className="size-4 shrink-0 text-green" />
          ) : (
            <LockIcon aria-hidden className="size-4 shrink-0 text-gold" />
          )
        ) : (
          <LockOpenIcon aria-hidden className="size-4 shrink-0 text-ink-muted" />
        )}
        <span className={cn("min-w-0 flex-1 truncate", item.done && "text-ink-muted line-through")}>
          {who ? t("taskWho", { title, name: who }) : title}
        </span>
        {canEdit && (
          <button
            type="button"
            onClick={() => remove.mutate(item.dependencyId)}
            aria-label={t("remove", { title })}
            title={t("remove", { title })}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-7"
          >
            <XIcon aria-hidden className="size-3.5" />
          </button>
        )}
      </li>
    );
  };

  return (
    <section
      aria-labelledby={`relay-${task.id}`}
      className="flex flex-col gap-2"
      data-testid="task-relays"
    >
      <h4 id={`relay-${task.id}`} className="micro-label">
        {t("title")}
      </h4>
      {blockers.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <p className="text-xs text-ink-muted">{t("waitsFor")}</p>
          <ul className="flex flex-col">{blockers.map((item) => row(item, "blocker"))}</ul>
        </div>
      )}
      <div className="flex flex-col gap-0.5">
        <p className="text-xs text-ink-muted">{t("opens")}</p>
        {unlocks.length > 0 && (
          <ul className="flex flex-col">{unlocks.map((item) => row(item, "unlock"))}</ul>
        )}
        {canEdit &&
          (picking ? (
            <RelayPicker
              exclude={
                new Set([
                  task.id,
                  ...unlocks.map((item) => item.id),
                  ...blockers.map((item) => item.id),
                ])
              }
              onCancel={() => setPicking(false)}
              onPick={(picked) => {
                setError(null);
                setDependency.mutate(
                  {
                    blocker: { kind: task.kind as "milestone" | "crm", id: task.id },
                    blocked: picked,
                  },
                  {
                    onSuccess: () => setPicking(false),
                    onError: (cause) => {
                      const code = collabErrorOf(cause).code;
                      setError(
                        t(
                          code === "cycle"
                            ? "cycle"
                            : code === "forbidden"
                              ? "forbidden"
                              : "failed",
                        ),
                      );
                    },
                  },
                );
              }}
            />
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              data-testid="relay-add"
              onClick={() => setPicking(true)}
            >
              <PlusIcon aria-hidden data-icon="inline-start" />
              {t("add")}
            </Button>
          ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-pink">
          {error}
        </p>
      )}
    </section>
  );
}

function RelayPicker({
  exclude,
  onPick,
  onCancel,
}: {
  exclude: ReadonlySet<string>;
  onPick: (task: { kind: "milestone" | "crm"; id: string }) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("taskCollab.relay");
  const [query, setQuery] = useState("");
  const candidates = useRelayCandidates(query, true);
  const options = (candidates.data ?? []).filter((option) => !exclude.has(option.id)).slice(0, 12);
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-canvas-deep/40 p-2">
      <label className="relative flex items-center">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute left-3 size-4 text-ink-muted"
        />
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
            if (event.key === "Escape") {
              event.stopPropagation();
              onCancel();
            }
          }}
          placeholder={t("search")}
          aria-label={t("search")}
          className="pl-9"
          data-testid="relay-search"
        />
      </label>
      <ul
        className="flex max-h-60 flex-col overflow-y-auto"
        role="listbox"
        aria-label={t("candidates")}
      >
        {options.map((option) => (
          <li key={`${option.kind}:${option.id}`} role="option" aria-selected={false}>
            <button
              type="button"
              onClick={() => onPick({ kind: option.kind, id: option.id })}
              className="flex min-h-11 w-full cursor-pointer flex-col items-start justify-center rounded-lg px-2 text-left text-sm text-ink-soft outline-none hover:bg-surface-hover hover:text-ink focus-visible:bg-surface-hover mouse:min-h-9"
            >
              <span className="truncate">{option.title}</span>
              <span className="text-xs text-ink-muted">
                {option.kind === "crm"
                  ? t("kindCrm")
                  : t("kindMilestone", { milestone: option.group ?? "" })}
              </span>
            </button>
          </li>
        ))}
        {!candidates.isPending && options.length === 0 && (
          <li className="px-2 py-2 text-sm text-ink-muted">{t("none")}</li>
        )}
      </ul>
      <Button type="button" variant="ghost" size="sm" className="self-end" onClick={onCancel}>
        {t("cancel")}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Files and links
// ---------------------------------------------------------------------------

const LINK_ICONS: Record<LinkKind, typeof LinkIcon> = {
  google_drive: HardDriveIcon,
  google_docs: FileTextIcon,
  youtube: CirclePlayIcon,
  figma: PenToolIcon,
  canva: PaletteIcon,
  dropbox: BoxIcon,
  web: GlobeIcon,
};

function AttachmentsSection({
  task,
  files,
  links,
  writable,
  busy,
  onFiles,
  onLink,
}: {
  task: TaskRef;
  files: TaskAttachment[];
  links: TaskLink[];
  writable: boolean;
  busy: boolean;
  onFiles: (files: File[], how: "button" | "paste") => void;
  onLink: (url: string, title: string | null) => Promise<boolean>;
}) {
  const t = useTranslations("taskCollab.files");
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [urlProblem, setUrlProblem] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  // A file or an address pasted anywhere in the section (not in a field) is added.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || !writable) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      const pastedFiles = [...(event.clipboardData?.files ?? [])];
      if (pastedFiles.length) {
        event.preventDefault();
        onFiles(pastedFiles, "paste");
        return;
      }
      const link = pastedLink(event.clipboardData?.getData("text") ?? "");
      if (link) {
        event.preventDefault();
        void onLink(link, null);
      }
    };
    node.addEventListener("paste", onPaste);
    return () => node.removeEventListener("paste", onPaste);
  }, [writable, onFiles, onLink]);

  async function submitLink() {
    const normalized = normalizeLinkUrl(url);
    if (!normalized.ok) {
      setUrlProblem(
        t(normalized.problem === "notHttps" ? "errors.notHttps" : "errors.invalidLink"),
      );
      return;
    }
    setUrlProblem(null);
    if (await onLink(normalized.url, title.trim() || null)) {
      setUrl("");
      setTitle("");
      setAdding(false);
    }
  }

  const empty = files.length === 0 && links.length === 0;
  if (!writable && empty) return null;

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby={`files-${task.id}`}
      className="flex flex-col gap-2 outline-none"
      data-testid="task-attachments"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={`files-${task.id}`} className="micro-label">
          {t("title")}
        </h4>
        {writable && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => fileInput.current?.click()}
              disabled={busy}
              data-testid="task-file-add"
            >
              {busy ? (
                <LoaderCircleIcon
                  aria-hidden
                  data-icon="inline-start"
                  className="animate-spin motion-reduce:animate-none"
                />
              ) : (
                <PaperclipIcon aria-hidden data-icon="inline-start" />
              )}
              {t("addFile")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAdding((value) => !value)}
              aria-expanded={adding}
              data-testid="task-link-add"
            >
              <LinkIcon aria-hidden data-icon="inline-start" />
              {t("addLink")}
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={TASK_FILE_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-label={t("addFile")}
              onChange={(event) => {
                if (event.target.files?.length) onFiles([...event.target.files], "button");
                event.target.value = "";
              }}
            />
          </div>
        )}
      </div>
      {adding && (
        <div
          className="flex flex-col gap-2 rounded-xl border border-line bg-canvas-deep/40 p-2 sm:flex-row sm:items-start"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void submitLink();
          }}
        >
          <Input
            autoFocus
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder={t("urlPlaceholder")}
            aria-label={t("url")}
            inputMode="url"
            data-testid="task-link-url"
            aria-invalid={Boolean(urlProblem)}
          />
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("namePlaceholder")}
            aria-label={t("name")}
            maxLength={200}
            data-testid="task-link-title"
          />
          <Button
            type="button"
            size="sm"
            className="shrink-0"
            data-testid="task-link-save"
            onClick={() => void submitLink()}
          >
            {t("saveLink")}
          </Button>
        </div>
      )}
      {urlProblem && (
        <p role="alert" className="text-xs text-pink">
          {urlProblem}
        </p>
      )}
      {empty ? (
        <p className="text-sm text-ink-muted">{t("empty")}</p>
      ) : (
        <ItemsList task={task} files={files} links={links} writable={writable} />
      )}
    </section>
  );
}

/** Files (a picture as a thumbnail, a PDF to open) and links as cards with their icon. */
export function ItemsList({
  task,
  files,
  links,
  writable,
}: {
  task: TaskRef;
  files: TaskAttachment[];
  links: TaskLink[];
  writable: boolean;
}) {
  const t = useTranslations("taskCollab.files");
  const settings = useFormatSettings();
  const { user } = useSession();
  // The owner of the company: its own space or a company the account added (38.1).
  const owner = useWorkspace().role === "owner";
  const removeFile = useRemoveFile(task);
  const removeLink = useRemoveLink(task);
  const canRemove = (createdBy: string | null) => writable && (createdBy === user.id || owner);
  return (
    <ul className="flex flex-col gap-1.5">
      {links.map((link) => {
        const kind = (linkKind(link.url) as LinkKind) ?? "web";
        const Icon = LINK_ICONS[kind] ?? GlobeIcon;
        return (
          <li
            key={link.id}
            className="flex min-h-11 items-center gap-2.5 rounded-xl border border-line bg-surface/60 px-3 py-1.5"
            data-testid="task-link"
            data-link-kind={kind}
          >
            <Icon aria-hidden className="size-4 shrink-0 text-teal" />
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="flex min-w-0 flex-1 flex-col text-sm outline-none focus-visible:ring-3 focus-visible:ring-violet/40"
            >
              <span className="truncate font-medium text-ink">
                {linkLabel(link.url, link.title)}
              </span>
              <span className="truncate text-xs text-ink-muted">{t(`kinds.${kind}`)}</span>
            </a>
            <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 text-ink-muted" />
            {canRemove(link.created_by) && (
              <RemoveButton
                label={t("removeLink", { name: linkLabel(link.url, link.title) })}
                onClick={() => removeLink.mutate(link.id)}
              />
            )}
          </li>
        );
      })}
      {files.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          size={formatFileSize(file.size_bytes, settings)}
          removable={canRemove(file.created_by)}
          onRemove={() => removeFile.mutate({ id: file.id, path: file.path })}
        />
      ))}
    </ul>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-pink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-7"
    >
      <Trash2Icon aria-hidden className="size-3.5" />
    </button>
  );
}

function FileRow({
  file,
  size,
  removable,
  onRemove,
}: {
  file: TaskAttachment;
  size: string;
  removable: boolean;
  onRemove: () => void;
}) {
  const t = useTranslations("taskCollab.files");
  const kind = previewKind(file.mime);
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    if (kind !== "image") return;
    let alive = true;
    void taskFileUrl(file.path).then((url) => alive && setThumb(url));
    return () => {
      alive = false;
    };
  }, [file.path, kind]);
  const Icon = kind === "video" ? FilmIcon : kind === "pdf" ? FileTextIcon : FileIcon;

  async function open(download: boolean) {
    const url = await taskFileUrl(file.path, download);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <li
      className="flex min-h-11 items-center gap-2.5 rounded-xl border border-line bg-surface/60 px-2 py-1.5"
      data-testid="task-file"
    >
      {thumb ? (
        // A signed link to a private file: never through the image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-hover text-ink-soft">
          <Icon aria-hidden className="size-4" />
        </span>
      )}
      <button
        type="button"
        onClick={() => void open(kind === null)}
        className="flex min-w-0 flex-1 cursor-pointer flex-col text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-violet/40"
        title={kind ? t("preview") : t("download")}
      >
        <span className="truncate font-medium text-ink">{file.name}</span>
        <span className="text-xs text-ink-muted">{size}</span>
      </button>
      {removable && (
        <RemoveButton label={t("removeFile", { name: file.name })} onClick={onRemove} />
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// The thread
// ---------------------------------------------------------------------------

function ThreadSection({
  task,
  assigneeId,
  canEdit,
  writable,
  loading,
  comments,
  files,
  links,
  viewers,
  onCommentFiles,
}: {
  task: TaskRef;
  assigneeId: string | null;
  canEdit: boolean;
  writable: boolean;
  loading: boolean;
  comments: TaskComment[];
  files: TaskAttachment[];
  links: TaskLink[];
  viewers: string[] | undefined;
  onCommentFiles: (files: File[], commentId: string) => Promise<void>;
}) {
  const t = useTranslations("taskCollab.thread");
  const { user } = useSession();
  const ownerOfSpace = useWorkspace().role === "owner";
  const add = useAddComment(task);
  const edit = useEditComment(task);
  const remove = useDeleteComment(task);
  const resolve = useResolveComment(task);
  const addLink = useAddLink(task);
  const names = useThreadNames(comments);
  const listEnd = useRef<HTMLDivElement | null>(null);
  const shown = comments;

  const extras = (commentId: string): ReactNode => {
    const ownFiles = files.filter((file) => file.comment_id === commentId);
    const ownLinks = links.filter((link) => link.comment_id === commentId);
    if (!ownFiles.length && !ownLinks.length) return null;
    return <ItemsList task={task} files={ownFiles} links={ownLinks} writable={writable} />;
  };

  return (
    <section
      aria-labelledby={`thread-${task.id}`}
      className="flex flex-col gap-2"
      data-testid="task-thread"
    >
      <h4 id={`thread-${task.id}`} className="micro-label">
        {t("title")}
      </h4>
      {loading ? (
        <p className="text-sm text-ink-muted">{t("loading")}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-muted">{t("empty")}</p>
      ) : (
        <ol className="flex flex-col">
          {shown.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              personName={names.personName}
              recordName={names.recordName}
              viewers={viewers}
              canResolve={
                writable &&
                (comment.author_id === user.id ||
                  assigneeId === user.id ||
                  ownerOfSpace ||
                  canEdit)
              }
              attachments={extras(comment.id)}
              onEdit={async (input) => {
                try {
                  await edit.mutateAsync({ id: comment.id, ...input });
                  return true;
                } catch {
                  return false;
                }
              }}
              onDelete={() => remove.mutate(comment.id)}
              onResolve={(resolved) => resolve.mutate({ id: comment.id, resolved })}
            />
          ))}
        </ol>
      )}
      <div ref={listEnd} />
      {writable && (
        <CommentComposer
          viewers={viewers}
          onSubmit={async (draft) => {
            try {
              const comment = await add.mutateAsync({
                body: draft.body,
                needsAction: draft.needsAction,
              });
              for (const url of draft.links) {
                await addLink
                  .mutateAsync({ url, commentId: comment.id, how: "paste" })
                  .catch(() => undefined);
              }
              if (draft.files.length) await onCommentFiles(draft.files, comment.id);
              requestAnimationFrame(() => listEnd.current?.scrollIntoView({ block: "nearest" }));
              return true;
            } catch {
              return false;
            }
          }}
        />
      )}
    </section>
  );
}

"use client";

import {
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AtSignIcon,
  CheckCircle2Icon,
  CircleIcon,
  ClipboardCheckIcon,
  ContactIcon,
  HandshakeIcon,
  HashIcon,
  LoaderCircleIcon,
  NotebookPenIcon,
  PaperclipIcon,
  PencilIcon,
  SendHorizontalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/avatar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useActiveMembers } from "@/features/account/active-members";
import { MemberAvatar } from "@/features/account/member-avatar";
import { useSession } from "@/features/account/queries";
import { insertMention, mentionQueryAt } from "@/features/chat/logic";
import { continueBullet } from "@/features/pipeline/history/entry-text";
import { normalizeText } from "@/features/search/search-logic";
import { formatRelativeTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  commentRecordHref,
  decodeComment,
  encodeComment,
  parseComment,
  recordQueryAt,
  recordsIn,
  type CommentInline,
  type CommentRecord,
  type ComposerMention,
  type ComposerRecord,
} from "./comment-text";
import { TASK_FILE_ACCEPT } from "./files";
import { pastedLink } from "./links";
import { useRecordNames } from "./record-names";
import { COMMENT_MAX, type TaskComment } from "./types";
import { ViaBadge } from "./via-badge";

/**
 * The thread of a task (34.2): comments oldest first, the field "Write a
 * comment…" under them. Enter sends, Shift+Enter is a new line; @ a
 * colleague who sees the task, # a contact, a deal or a note. A comment can
 * ask for work ("to work on"); whoever works on the task ticks it resolved.
 */

const UUID = /^[0-9a-f-]{36}$/i;

export function CommentText({
  text,
  personName,
  recordName,
}: {
  text: string;
  personName: (userId: string) => string | null;
  recordName: (record: CommentRecord) => string | null;
}) {
  const t = useTranslations("taskCollab.thread");
  const blocks = useMemo(() => parseComment(text), [text]);
  const inline = (parts: CommentInline[], key: string) =>
    parts.map((part, index) => {
      const id = `${key}-${index}`;
      switch (part.type) {
        case "text":
          return <Fragment key={id}>{part.text}</Fragment>;
        case "bold":
          return (
            <strong key={id} className="font-semibold text-ink">
              {part.text}
            </strong>
          );
        case "link":
          return (
            <a
              key={id}
              href={part.href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-teal underline decoration-teal/40 underline-offset-2 [overflow-wrap:anywhere] hover:decoration-teal"
            >
              {part.text}
            </a>
          );
        case "mention":
          return (
            <span key={id} className="font-medium text-violet">
              @{personName(part.userId) ?? t("someone")}
            </span>
          );
        case "record": {
          const Icon =
            part.record.kind === "deal"
              ? HandshakeIcon
              : part.record.kind === "note"
                ? NotebookPenIcon
                : ContactIcon;
          return (
            <Link
              key={id}
              href={commentRecordHref(part.record)}
              className="mx-0.5 inline-flex items-center gap-1 rounded-full border border-teal/30 bg-teal/10 px-1.5 align-baseline text-[0.92em] text-ink outline-none hover:border-teal/60 focus-visible:ring-3 focus-visible:ring-teal/40"
            >
              <Icon aria-hidden className="size-3 text-teal" />
              {recordName(part.record) ?? t("someRecord")}
            </Link>
          );
        }
      }
    });
  return (
    <div className="flex flex-col gap-1.5 text-[15px] leading-6 text-ink [overflow-wrap:anywhere] mouse:text-sm">
      {blocks.map((block, index) =>
        block.type === "bullets" ? (
          <ul key={index} className="flex list-disc flex-col gap-0.5 pl-5 marker:text-ink-muted">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{inline(item, `${index}-${itemIndex}`)}</li>
            ))}
          </ul>
        ) : (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                {inline(line, `${index}-${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </div>
  );
}

export type CommentDraftResult = {
  body: string;
  needsAction: boolean;
  files: File[];
  links: string[];
};

type Suggest = { kind: "person" | "record"; start: number; query: string };
type RecordOption = { kind: CommentRecord["kind"]; id: string; label: string };

/** Contacts, deals and notes for "#", by the reader's own client. */
function useRecordSearch(query: string | null) {
  const text = query?.trim() ?? "";
  return useQuery({
    queryKey: ["task-collab", "record-search", text],
    enabled: query !== null,
    staleTime: 15_000,
    queryFn: async (): Promise<RecordOption[]> => {
      const supabase = createClient();
      const safe = text.replace(/[,()*%_\\]/g, " ").trim();
      const pattern = `%${safe}%`;
      let contacts = supabase
        .from("contacts")
        .select("id, company_name, first_name, last_name")
        .order("updated_at", { ascending: false })
        .limit(5);
      let deals = supabase
        .from("deals")
        .select("id, title")
        .order("updated_at", { ascending: false })
        .limit(4);
      let notes = supabase
        .from("notes")
        .select("id, title")
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(3);
      if (safe) {
        contacts = contacts.or(
          `company_name.ilike.${pattern},first_name.ilike.${pattern},last_name.ilike.${pattern}`,
        );
        deals = deals.ilike("title", pattern);
        notes = notes.ilike("title", pattern);
      }
      const [a, b, c] = await Promise.all([contacts, deals, notes]);
      const label = (row: {
        company_name: string | null;
        first_name: string | null;
        last_name: string | null;
      }) =>
        row.company_name?.trim() ||
        [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
      return [
        ...(a.data ?? []).map((row) => ({
          kind: "contact" as const,
          id: row.id,
          label: label(row),
        })),
        ...(b.data ?? []).map((row) => ({ kind: "deal" as const, id: row.id, label: row.title })),
        ...(c.data ?? []).map((row) => ({
          kind: "note" as const,
          id: row.id,
          label: row.title || "…",
        })),
      ].filter((option) => option.label);
    },
  });
}

/** The field under the thread; also edits a comment in place. */
export function CommentComposer({
  viewers,
  onSubmit,
  initial,
  mode = "new",
  onCancel,
  autoFocus,
}: {
  /** Account ids of the people who see the task: whom @ offers. */
  viewers: readonly string[] | undefined;
  onSubmit: (draft: CommentDraftResult) => Promise<boolean>;
  initial?: {
    text: string;
    mentions: ComposerMention[];
    records: ComposerRecord[];
    needsAction: boolean;
  };
  mode?: "new" | "edit";
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const t = useTranslations("taskCollab.thread");
  const { user } = useSession();
  const members = useActiveMembers();
  const [text, setText] = useState(initial?.text ?? "");
  const [mentions, setMentions] = useState<ComposerMention[]>(initial?.mentions ?? []);
  const [records, setRecords] = useState<ComposerRecord[]>(initial?.records ?? []);
  const [needsAction, setNeedsAction] = useState(initial?.needsAction ?? false);
  const [files, setFiles] = useState<File[]>([]);
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const recordSearch = useRecordSearch(suggest?.kind === "record" ? suggest.query : null);

  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 280)}px`;
  }, [text]);

  const people = useMemo(() => {
    const allowed = viewers ? new Set(viewers) : null;
    return (members.data ?? [])
      .filter((member) => member.userId !== user.id && (!allowed || allowed.has(member.userId)))
      .map((member) => ({
        id: member.userId,
        label: member.name,
        avatar: member.avatarUrl,
        username: member.username,
      }));
  }, [members.data, viewers, user.id]);

  const options = useMemo(() => {
    if (!suggest) return [];
    if (suggest.kind === "record") {
      return (recordSearch.data ?? [])
        .slice(0, 8)
        .map((option) => ({ ...option, avatar: null, username: null as string | null }));
    }
    const query = normalizeText(suggest.query);
    // The @username finds the person too (34.4).
    return people
      .filter(
        (person) =>
          (person.label && normalizeText(person.label).includes(query)) ||
          (person.username !== null && person.username.startsWith(query)),
      )
      .slice(0, 6)
      .map((person) => ({ ...person, kind: "person" as const }));
  }, [suggest, people, recordSearch.data]);

  function readSuggest(value: string, caret: number) {
    const person = mentionQueryAt(value, caret);
    if (person && people.length) {
      setSuggest({ kind: "person", ...person });
      setHighlight(0);
      return;
    }
    const record = recordQueryAt(value, caret);
    if (record) {
      setSuggest({ kind: "record", ...record });
      setHighlight(0);
      return;
    }
    setSuggest(null);
  }

  function pick(option: { kind: string; id: string; label: string }) {
    const node = field.current;
    if (!node || !suggest) return;
    const caret = node.selectionStart ?? text.length;
    const inserted = insertMention(text, { start: suggest.start, caret }, option.label);
    if (suggest.kind === "person") {
      setText(inserted.text);
      setMentions((current) => [
        ...current.filter((item) => item.member !== option.id),
        { member: option.id, label: option.label },
      ]);
    } else {
      setText(`${inserted.text.slice(0, suggest.start)}#${inserted.text.slice(suggest.start + 1)}`);
      setRecords((current) => [
        ...current.filter((item) => item.id !== option.id),
        { kind: option.kind as CommentRecord["kind"], id: option.id, label: option.label },
      ]);
    }
    setSuggest(null);
    requestAnimationFrame(() => {
      node.focus();
      node.setSelectionRange(inserted.caret, inserted.caret);
    });
  }

  function startMark(mark: "@" | "#") {
    const node = field.current;
    const caret = node?.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const lead = before && !/\s$/.test(before) ? " " : "";
    const next = `${before}${lead}${mark}${text.slice(caret)}`;
    setText(next);
    const at = caret + lead.length + 1;
    requestAnimationFrame(() => {
      node?.focus();
      node?.setSelectionRange(at, at);
      readSuggest(next, at);
    });
  }

  async function submit() {
    if (busy) return;
    const body = encodeComment(text, mentions, records);
    if (!body && !files.length) return;
    if (body.length > COMMENT_MAX) {
      setProblem(t("errors.tooLong", { max: COMMENT_MAX }));
      return;
    }
    // The web addresses of the text also become the task's links (at most five).
    const links = [
      ...new Set(
        [...body.matchAll(/https:\/\/[^\s<>"')\]]+/gi)]
          .map((match) => pastedLink(match[0]))
          .filter(Boolean),
      ),
    ].slice(0, 5) as string[];
    setProblem(null);
    setBusy(true);
    const kept = { text, mentions, records, needsAction, files };
    if (mode === "new") {
      setText("");
      setMentions([]);
      setRecords([]);
      setNeedsAction(false);
      setFiles([]);
    }
    const ok = await onSubmit({
      body: body || t("filesOnly"),
      needsAction,
      files: kept.files,
      links,
    });
    setBusy(false);
    if (!ok && mode === "new") {
      setText(kept.text);
      setMentions(kept.mentions);
      setRecords(kept.records);
      setNeedsAction(kept.needsAction);
      setFiles(kept.files);
      setProblem(t("errors.saveFailed"));
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (suggest && options.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setHighlight((current) => (current + step + options.length) % options.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pick(options[Math.min(highlight, options.length - 1)]!);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSuggest(null);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      void submit();
      return;
    }
    if (event.key === "Enter" && event.shiftKey) {
      const node = event.currentTarget;
      const next = continueBullet(text, node.selectionStart ?? text.length);
      if (next) {
        event.preventDefault();
        setText(next.text);
        requestAnimationFrame(() => node.setSelectionRange(next.caret, next.caret));
      }
      return;
    }
    if (event.key === "Escape" && mode === "edit") {
      event.preventDefault();
      event.stopPropagation();
      onCancel?.();
    }
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = [...event.clipboardData.files];
    if (!pasted.length) return;
    event.preventDefault();
    setFiles((current) => [...current, ...pasted].slice(0, 10));
  }

  const chip =
    "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs text-ink-muted outline-none transition-colors hover:bg-surface-hover hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-7";
  const ready = text.trim() !== "" || files.length > 0;

  return (
    <div
      className="flex flex-col gap-1.5"
      data-testid={mode === "new" ? "task-comment-composer" : "task-comment-editor"}
    >
      <div className="relative flex items-end gap-2 rounded-2xl border border-line bg-canvas-deep/40 pr-1.5 pl-3 transition-colors focus-within:border-violet/60">
        <textarea
          ref={field}
          rows={1}
          value={text}
          autoFocus={autoFocus}
          maxLength={COMMENT_MAX + 500}
          placeholder={t("placeholder")}
          aria-label={t("placeholder")}
          aria-autocomplete="list"
          data-testid="task-comment-field"
          onChange={(event) => {
            setText(event.target.value);
            readSuggest(
              event.target.value,
              event.target.selectionStart ?? event.target.value.length,
            );
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => window.setTimeout(() => setSuggest(null), 150)}
          className="max-h-72 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-6 text-ink outline-none placeholder:text-ink-muted mouse:min-h-10 mouse:text-sm"
        />
        {(ready || mode === "edit") && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void submit()}
            disabled={busy}
            aria-label={mode === "edit" ? t("saveEdit") : t("send")}
            title={mode === "edit" ? t("saveEdit") : t("sendHint")}
            data-testid="task-comment-send"
            className="mb-1 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-violet text-white outline-none transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-violet/40 disabled:opacity-50 mouse:size-8"
          >
            {busy ? (
              <LoaderCircleIcon
                aria-hidden
                className="size-4 animate-spin motion-reduce:animate-none"
              />
            ) : (
              <SendHorizontalIcon aria-hidden className="size-4" />
            )}
          </button>
        )}
        {suggest && options.length > 0 && (
          <ul
            role="listbox"
            aria-label={suggest.kind === "person" ? t("mentionPeople") : t("mentionRecords")}
            className="absolute bottom-full left-0 z-popover mb-1 w-72 max-w-full overflow-hidden rounded-xl border border-line-strong bg-surface p-1 shadow-popover"
          >
            {options.map((option, index) => {
              const Icon =
                option.kind === "deal"
                  ? HandshakeIcon
                  : option.kind === "note"
                    ? NotebookPenIcon
                    : ContactIcon;
              return (
                <li
                  key={`${option.kind}:${option.id}`}
                  role="option"
                  aria-selected={index === highlight}
                >
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(option)}
                    className={cn(
                      "flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm text-ink-soft mouse:min-h-9",
                      index === highlight && "bg-surface-hover text-ink",
                    )}
                  >
                    {option.kind === "person" ? (
                      <Avatar
                        src={option.avatar}
                        name={option.label}
                        className="size-6 text-[10px]"
                      />
                    ) : (
                      <Icon aria-hidden className="size-4 text-teal" />
                    )}
                    <span className="truncate">{option.label}</span>
                    {option.username && (
                      <span className="ml-auto shrink-0 truncate text-xs text-ink-muted">
                        @{option.username}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {files.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("pendingFiles")}>
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface-hover/60 py-1 pr-1 pl-2.5 text-xs text-ink-soft"
            >
              <PaperclipIcon aria-hidden className="size-3.5" />
              <span className="max-w-48 truncate">{file.name || t("pastedFile")}</span>
              <button
                type="button"
                onClick={() => setFiles((current) => current.filter((_, at) => at !== index))}
                aria-label={t("removePending", { name: file.name || t("pastedFile") })}
                title={t("removePending", { name: file.name || t("pastedFile") })}
                className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-6"
              >
                <XIcon aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-0.5 gap-y-1">
        <button
          type="button"
          className={cn(chip, needsAction && "bg-orange/10 text-orange")}
          aria-pressed={needsAction}
          onClick={() => setNeedsAction((value) => !value)}
          data-testid="task-comment-needs-action"
          title={t("needsActionHint")}
        >
          <ClipboardCheckIcon aria-hidden className="size-3.5" />
          {t("needsAction")}
        </button>
        {people.length > 0 && (
          <button type="button" className={chip} onClick={() => startMark("@")}>
            <AtSignIcon aria-hidden className="size-3.5" />
            {t("mention")}
          </button>
        )}
        <button type="button" className={chip} onClick={() => startMark("#")}>
          <HashIcon aria-hidden className="size-3.5" />
          {t("record")}
        </button>
        {mode === "new" && (
          <>
            <button type="button" className={chip} onClick={() => fileInput.current?.click()}>
              <PaperclipIcon aria-hidden className="size-3.5" />
              {t("attach")}
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={TASK_FILE_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-label={t("attach")}
              onChange={(event) => {
                if (event.target.files?.length) {
                  const picked = [...event.target.files];
                  setFiles((current) => [...current, ...picked].slice(0, 10));
                }
                event.target.value = "";
              }}
            />
          </>
        )}
        {mode === "edit" && (
          <button type="button" className={cn(chip, "ml-auto")} onClick={() => onCancel?.()}>
            {t("cancelEdit")}
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-xs text-pink">
          {problem}
        </p>
      )}
    </div>
  );
}

/** One comment: who, when, how, the text; editing, deleting and resolving where allowed. */
export function CommentItem({
  comment,
  personName,
  recordName,
  canResolve,
  viewers,
  onEdit,
  onDelete,
  onResolve,
  attachments,
}: {
  comment: TaskComment;
  personName: (userId: string) => string | null;
  recordName: (record: CommentRecord) => string | null;
  canResolve: boolean;
  viewers: readonly string[] | undefined;
  onEdit: (input: { body: string; needsAction: boolean }) => Promise<boolean>;
  onDelete: () => void;
  onResolve: (resolved: boolean) => void;
  attachments?: ReactNode;
}) {
  const t = useTranslations("taskCollab.thread");
  const locale = useLocale();
  const { user } = useSession();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const own = comment.author_id === user.id;
  const name = comment.author_id ? (personName(comment.author_id) ?? t("someone")) : t("someone");
  const deleted = Boolean(comment.deleted_at);
  const open = comment.needs_action && !comment.resolved_at;

  return (
    <li
      className={cn(
        "flex gap-2.5 rounded-xl py-2",
        open && "-mx-2 border border-orange/30 bg-orange/5 px-2",
      )}
      data-testid="task-comment"
      data-needs-action={comment.needs_action ? (open ? "open" : "resolved") : undefined}
    >
      <MemberAvatar userId={comment.author_id} name={name} className="mt-0.5 size-7 text-[10px]" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
          <span className="text-sm font-medium text-ink">{name}</span>
          <time dateTime={comment.created_at} title={comment.created_at}>
            {formatRelativeTime(new Date(comment.created_at), new Date(), locale)}
          </time>
          <ViaBadge via={comment.via} client={comment.via_client} compact />
          {comment.edited_at && !deleted && <span>{t("edited")}</span>}
        </p>
        {deleted ? (
          <p className="text-sm text-ink-muted italic">{t("deleted")}</p>
        ) : editing ? (
          <CommentComposer
            mode="edit"
            autoFocus
            viewers={viewers}
            initial={{
              ...decodeComment(
                comment.body,
                (id) => personName(id) ?? t("someone"),
                (record) => recordName(record) ?? t("someRecord"),
              ),
              needsAction: comment.needs_action,
            }}
            onCancel={() => setEditing(false)}
            onSubmit={async (draft) => {
              const ok = await onEdit({ body: draft.body, needsAction: draft.needsAction });
              if (ok) setEditing(false);
              return ok;
            }}
          />
        ) : (
          <CommentText text={comment.body} personName={personName} recordName={recordName} />
        )}
        {attachments}
        {!deleted && !editing && (
          <div className="flex flex-wrap items-center gap-1">
            {comment.needs_action && (
              <button
                type="button"
                disabled={!canResolve}
                onClick={() => onResolve(open)}
                data-testid="task-comment-resolve"
                aria-pressed={!open}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-violet/40 disabled:cursor-default mouse:min-h-7",
                  open ? "text-orange hover:bg-orange/10" : "text-green hover:bg-green/10",
                )}
              >
                {open ? (
                  <CircleIcon aria-hidden className="size-3.5" />
                ) : (
                  <CheckCircle2Icon aria-hidden className="size-3.5" />
                )}
                {open ? (canResolve ? t("markResolved") : t("toWorkOn")) : t("resolved")}
              </button>
            )}
            {own && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-label={t("edit")}
                  title={t("edit")}
                  className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-7"
                >
                  <PencilIcon aria-hidden className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  aria-label={t("delete")}
                  title={t("delete")}
                  className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-pink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-7"
                >
                  <Trash2Icon aria-hidden className="size-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        closeLabel={t("cancel")}
        onConfirm={() => {
          setConfirming(false);
          onDelete();
        }}
      />
    </li>
  );
}

/** Names for a thread: people of the company and the records it points at. */
export function useThreadNames(comments: readonly TaskComment[]) {
  const members = useActiveMembers();
  const records = useMemo(() => comments.flatMap((comment) => recordsIn(comment.body)), [comments]);
  const names = useRecordNames(records);
  return {
    personName: (userId: string) =>
      UUID.test(userId)
        ? (members.data?.find((member) => member.userId === userId)?.name ?? null)
        : null,
    recordName: (record: CommentRecord) => names.data?.get(`${record.kind}:${record.id}`) ?? null,
  };
}

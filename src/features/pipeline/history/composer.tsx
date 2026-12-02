"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import {
  AtSignIcon,
  CalendarClockIcon,
  ContactIcon,
  LoaderCircleIcon,
  PaperclipIcon,
  SendHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { Avatar } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSession } from "@/features/account/queries";
import { useActiveMembers } from "@/features/account/active-members";
import { insertMention, mentionQueryAt } from "@/features/chat/logic";
import { CHAT_FILE_ACCEPT, chatFileType } from "@/features/chat/types";
import { ACTIVITY_ICONS } from "@/features/contacts/activity-panel";
import { normalizeText } from "@/features/search/search-logic";
import { dayMoment } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { contactLabel } from "../board-logic";
import { useDealContacts } from "../queries";
import {
  EMPTY_DRAFT,
  ENTRY_FILES_MAX,
  ENTRY_FILE_MAX_BYTES,
  ENTRY_MAX,
  ENTRY_TYPES,
  draftKey,
  isDraftEmpty,
  occurredAtProblem,
  parseDraft,
  serializeDraft,
  type EntryDraft,
  type EntryType,
} from "./entries";
import {
  continueBullet,
  contactQueryAt,
  encodeEntry,
  type ComposerContact,
  type ComposerMention,
} from "./entry-text";
import { removeUploadedFile, uploadEntryFile } from "./queries";

/**
 * The field "Zapiš, co se stalo…" (33.1): one line that grows as you write,
 * Enter saves, Shift+Enter is a new line (continuing a bullet), Esc throws
 * the text away. Under it, only when wanted: the kind of entry, "it happened
 * another time", files (also pasted), @ a colleague and # a contact of the
 * deal. The written text waits per deal until it is saved (a draft in the
 * browser), so closing the window loses nothing. The same field writes a new
 * entry everywhere and edits one in the timeline.
 */

export type ComposerFile = {
  key: string;
  name: string;
  type: string;
  /** Set when the upload finished (or the file was already saved). */
  path: string | null;
  failed: boolean;
};

export type ComposerPayload = {
  content: string;
  type: EntryType;
  occurredAt: string | null;
  files: { path: string; name: string; type: string }[];
};

type Props = {
  dealId: string;
  /** The deal's space: its files go into its folder. */
  spaceId: string;
  /** Saves; the field empties at once and gets the text back when it fails. */
  onSubmit: (payload: ComposerPayload) => Promise<boolean>;
  /** A new entry keeps its draft per deal; an edit starts from the entry. */
  mode?: "new" | "edit";
  initial?: Partial<EntryDraft> & { files?: ComposerFile[] };
  onCancel?: () => void;
  autoFocus?: boolean;
  /** Smaller, for Grady's bubble. */
  compact?: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  className?: string;
  "data-tutorial"?: string;
};

type Suggest =
  | { kind: "person"; start: number; query: string }
  | { kind: "contact"; start: number; query: string };

const MAX_FIELD_PX = 320;

export function DealEntryComposer({
  dealId,
  spaceId,
  onSubmit,
  mode = "new",
  initial,
  onCancel,
  autoFocus,
  compact,
  inputRef,
  className,
  "data-tutorial": tutorial,
}: Props) {
  const t = useTranslations("pipeline.history");
  const tTypes = useTranslations("contacts.activity.types");
  const { user } = useSession();
  const settings = useFormatSettings();
  const fieldId = useId();
  const key = mode === "new" ? draftKey(user.id, dealId) : null;

  const [draft, setDraft] = useState<EntryDraft>(() => {
    const stored =
      key && typeof window !== "undefined"
        ? parseDraft(window.localStorage.getItem(key), new Date())
        : null;
    return stored ?? { ...EMPTY_DRAFT, ...initial };
  });
  const [files, setFiles] = useState<ComposerFile[]>(initial?.files ?? []);
  const [showWhen, setShowWhen] = useState(Boolean(initial?.occurredAt));
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const setRefs = useCallback(
    (node: HTMLTextAreaElement | null) => {
      field.current = node;
      if (typeof inputRef === "function") inputRef(node);
      else if (inputRef) inputRef.current = node;
    },
    [inputRef],
  );

  // The draft waits in the browser, per account and deal, written with every
  // change (a closed window or a reload loses nothing); an empty one goes.
  useEffect(() => {
    if (!key) return;
    try {
      if (isDraftEmpty(draft)) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, serializeDraft(draft, new Date()));
    } catch {
      // A full or blocked storage only loses the draft.
    }
  }, [draft, key]);

  // One line that grows with the text, up to a limit, then scrolls.
  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, MAX_FIELD_PX)}px`;
  }, [draft.text]);

  useEffect(() => {
    if (!autoFocus) return;
    const node = field.current;
    if (!node) return;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  }, [autoFocus]);

  const members = useActiveMembers();
  const dealContacts = useDealContacts(dealId);
  const people = useMemo(
    () =>
      (members.data ?? [])
        .filter((member) => member.userId !== user.id)
        .map((member) => ({ id: member.userId, label: member.name, avatar: member.avatarUrl })),
    [members.data, user.id],
  );
  const contacts = useMemo(
    () =>
      (dealContacts.data ?? []).flatMap((link) =>
        link.contact ? [{ id: link.contact_id, label: contactLabel(link.contact) }] : [],
      ),
    [dealContacts.data],
  );
  const options = useMemo(() => {
    if (!suggest) return [];
    const query = normalizeText(suggest.query);
    const list = suggest.kind === "person" ? people : contacts;
    return list
      .filter((item) => item.label && normalizeText(item.label).includes(query))
      .slice(0, 6);
  }, [suggest, people, contacts]);

  const update = (change: Partial<EntryDraft>) =>
    setDraft((current) => ({ ...current, ...change }));

  function readSuggest(text: string, caret: number) {
    const person = mentionQueryAt(text, caret);
    if (person && people.length) {
      setSuggest({ kind: "person", ...person });
      setHighlight(0);
      return;
    }
    const contact = contactQueryAt(text, caret);
    if (contact && contacts.length) {
      setSuggest({ kind: "contact", ...contact });
      setHighlight(0);
      return;
    }
    setSuggest(null);
  }

  function pick(option: { id: string; label: string }) {
    const node = field.current;
    if (!node || !suggest) return;
    const caret = node.selectionStart ?? draft.text.length;
    const inserted = insertMention(draft.text, { start: suggest.start, caret }, option.label);
    // "@Jana " / "#Novák ": the mark the text was typed with stays.
    const text =
      suggest.kind === "contact"
        ? `${inserted.text.slice(0, suggest.start)}#${inserted.text.slice(suggest.start + 1)}`
        : inserted.text;
    if (suggest.kind === "person") {
      const mention: ComposerMention = { member: option.id, label: option.label };
      update({
        text,
        mentions: [...draft.mentions.filter((item) => item.member !== option.id), mention],
      });
    } else {
      const contact: ComposerContact = { contact: option.id, label: option.label };
      update({
        text,
        contacts: [...draft.contacts.filter((item) => item.contact !== option.id), contact],
      });
    }
    setSuggest(null);
    requestAnimationFrame(() => {
      node.focus();
      node.setSelectionRange(inserted.caret, inserted.caret);
    });
  }

  function startMark(mark: "@" | "#") {
    const node = field.current;
    const caret = node?.selectionStart ?? draft.text.length;
    const before = draft.text.slice(0, caret);
    const lead = before && !/\s$/.test(before) ? " " : "";
    const text = `${before}${lead}${mark}${draft.text.slice(caret)}`;
    update({ text });
    const at = caret + lead.length + 1;
    requestAnimationFrame(() => {
      node?.focus();
      node?.setSelectionRange(at, at);
      readSuggest(text, at);
    });
  }

  async function addFiles(list: FileList | File[]) {
    setProblem(null);
    const room = ENTRY_FILES_MAX - files.length;
    const chosen = [...list].slice(0, Math.max(room, 0));
    if (list.length > chosen.length) setProblem(t("errors.tooManyFiles", { max: ENTRY_FILES_MAX }));
    for (const file of chosen) {
      const type = chatFileType(file);
      if (!type) {
        setProblem(t("errors.fileType"));
        continue;
      }
      if (file.size > ENTRY_FILE_MAX_BYTES) {
        setProblem(t("errors.fileTooLarge"));
        continue;
      }
      const item: ComposerFile = {
        key: crypto.randomUUID(),
        name: file.name || t("pastedImage"),
        type,
        path: null,
        failed: false,
      };
      setFiles((current) => [...current, item]);
      try {
        const uploaded = await uploadEntryFile(spaceId, dealId, file, type);
        setFiles((current) =>
          current.map((entry) =>
            entry.key === item.key ? { ...entry, path: uploaded.path } : entry,
          ),
        );
      } catch {
        setFiles((current) =>
          current.map((entry) => (entry.key === item.key ? { ...entry, failed: true } : entry)),
        );
      }
    }
  }

  function removeFile(file: ComposerFile) {
    setFiles((current) => current.filter((item) => item.key !== file.key));
    // An upload not yet saved with an entry goes right away; a saved one with the edit.
    const saved = initial?.files?.some((item) => item.path === file.path);
    if (file.path && !saved) void removeUploadedFile(file.path);
  }

  function clear() {
    setDraft({ ...EMPTY_DRAFT });
    setFiles([]);
    setShowWhen(false);
    setSuggest(null);
    setProblem(null);
  }

  async function submit() {
    if (busy) return;
    const content = encodeEntry(draft.text, draft.mentions, draft.contacts);
    const ready = files.filter((file) => file.path && !file.failed);
    if (!content && ready.length === 0) return;
    if (files.some((file) => !file.path && !file.failed)) {
      setProblem(t("errors.uploading"));
      return;
    }
    if (content.length > ENTRY_MAX) {
      setProblem(t("errors.tooLong", { max: ENTRY_MAX }));
      return;
    }
    if (occurredAtProblem(draft.occurredAt, new Date())) {
      setProblem(t("errors.future"));
      return;
    }
    const kept = { draft, files };
    setProblem(null);
    setBusy(mode === "edit");
    // A new entry: the field is ready for the next one at once.
    if (mode === "new") clear();
    const ok = await onSubmit({
      content,
      type: draft.type,
      occurredAt: draft.occurredAt,
      files: ready.map((file) => ({ path: file.path!, name: file.name, type: file.type })),
    });
    setBusy(false);
    if (!ok && mode === "new") {
      // Not written: the text comes back, unless something new was typed meanwhile.
      setDraft((current) => (isDraftEmpty(current) ? kept.draft : current));
      setFiles((current) => (current.length ? current : kept.files));
      setShowWhen(Boolean(kept.draft.occurredAt));
    }
    if (ok && mode === "new") field.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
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
      const next = continueBullet(draft.text, node.selectionStart ?? draft.text.length);
      if (next) {
        event.preventDefault();
        update({ text: next.text });
        requestAnimationFrame(() => node.setSelectionRange(next.caret, next.caret));
      }
      return;
    }
    if (event.key === "Escape") {
      // Esc throws the text away; with nothing written it leaves the field
      // (and lets the window close as usual).
      if (mode === "edit") {
        event.preventDefault();
        event.stopPropagation();
        onCancel?.();
        return;
      }
      if (!isDraftEmpty(draft) || files.length) {
        event.preventDefault();
        event.stopPropagation();
        for (const file of files) if (file.path) void removeUploadedFile(file.path);
        clear();
        return;
      }
      onCancel?.();
      event.currentTarget.blur();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = [...event.clipboardData.files];
    if (!pasted.length) return;
    event.preventDefault();
    void addFiles(pasted);
  }

  const when = draft.occurredAt
    ? dayMoment(new Date(draft.occurredAt), new Date(), settings)
    : null;
  const whenLabel = when
    ? when.day
      ? t(`when.${when.day}`, { time: when.time })
      : `${when.date} ${when.time}`
    : null;
  const TypeIcon = ACTIVITY_ICONS[draft.type];
  const hasText = draft.text.trim() !== "" || files.length > 0;
  const chip =
    "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs text-ink-muted outline-none transition-colors hover:bg-surface-hover hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-7";

  return (
    <div className={cn("flex flex-col gap-1.5", className)} data-tutorial={tutorial}>
      <div
        className={cn(
          "relative flex items-end gap-2 rounded-2xl border border-line bg-canvas-deep/40 pr-1.5 transition-colors focus-within:border-violet/60",
          compact ? "pl-3" : "pl-3.5",
        )}
      >
        <label htmlFor={fieldId} className="sr-only">
          {t("fieldLabel")}
        </label>
        <textarea
          ref={setRefs}
          id={fieldId}
          rows={1}
          value={draft.text}
          maxLength={ENTRY_MAX + 500}
          placeholder={t("placeholder")}
          onChange={(event) => {
            update({ text: event.target.value });
            readSuggest(
              event.target.value,
              event.target.selectionStart ?? event.target.value.length,
            );
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={() => window.setTimeout(() => setSuggest(null), 150)}
          aria-autocomplete="list"
          data-testid="deal-entry-field"
          className={cn(
            "max-h-80 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-6 text-ink outline-none placeholder:text-ink-muted mouse:min-h-10 mouse:text-sm",
          )}
        />
        {(hasText || mode === "edit") && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void submit()}
            disabled={busy}
            aria-label={mode === "edit" ? t("saveEdit") : t("save")}
            title={mode === "edit" ? t("saveEdit") : t("saveHint")}
            data-testid="deal-entry-save"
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
            aria-label={suggest.kind === "person" ? t("mentionPeople") : t("mentionContacts")}
            className="absolute top-full left-0 z-popover mt-1 w-64 max-w-full overflow-hidden rounded-xl border border-line-strong bg-surface p-1 shadow-popover"
          >
            {options.map((option, index) => (
              <li key={option.id} role="option" aria-selected={index === highlight}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(option)}
                  className={cn(
                    "flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm text-ink-soft mouse:min-h-9",
                    index === highlight && "bg-surface-hover text-ink",
                  )}
                >
                  {suggest.kind === "person" ? (
                    <Avatar
                      src={"avatar" in option ? (option.avatar as string | null) : null}
                      name={option.label}
                      className="size-6 text-[10px]"
                    />
                  ) : (
                    <ContactIcon aria-hidden className="size-4 text-teal" />
                  )}
                  <span className="truncate">{option.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {files.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("files")}>
          {files.map((file) => (
            <li
              key={file.key}
              className={cn(
                "inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface-hover/60 py-1 pr-1 pl-2.5 text-xs",
                file.failed ? "border-pink/50 text-pink" : "text-ink-soft",
              )}
            >
              {!file.path && !file.failed ? (
                <LoaderCircleIcon
                  aria-hidden
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                />
              ) : (
                <PaperclipIcon aria-hidden className="size-3.5" />
              )}
              <span className="max-w-48 truncate">
                {file.failed ? t("fileFailed", { name: file.name }) : file.name}
              </span>
              <button
                type="button"
                onClick={() => removeFile(file)}
                aria-label={t("removeFile", { name: file.name })}
                title={t("removeFile", { name: file.name })}
                className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-6"
              >
                <XIcon aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-0.5 gap-y-1">
        <Select value={draft.type} onValueChange={(value) => update({ type: value as EntryType })}>
          <SelectTrigger
            aria-label={t("typeLabel")}
            data-testid="deal-entry-type"
            className="h-11 w-auto gap-1.5 rounded-full border-transparent bg-transparent px-2.5 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink mouse:h-7"
          >
            <TypeIcon aria-hidden className="size-3.5" />
            <SelectValue>{tTypes(draft.type)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {ENTRY_TYPES.map((type) => {
              const Icon = ACTIVITY_ICONS[type];
              return (
                <SelectItem key={type} value={type}>
                  <Icon aria-hidden className="size-4" />
                  {tTypes(type)}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        <button
          type="button"
          className={cn(chip, draft.occurredAt && "text-violet")}
          onClick={() => {
            if (showWhen) {
              setShowWhen(false);
              update({ occurredAt: null });
            } else {
              setShowWhen(true);
              update({ occurredAt: draft.occurredAt ?? new Date().toISOString() });
            }
          }}
          aria-pressed={showWhen}
          data-testid="deal-entry-when"
        >
          <CalendarClockIcon aria-hidden className="size-3.5" />
          {whenLabel && showWhen ? whenLabel : t("anotherTime")}
          {showWhen && <XIcon aria-hidden className="size-3" />}
        </button>
        <button type="button" className={chip} onClick={() => fileInput.current?.click()}>
          <PaperclipIcon aria-hidden className="size-3.5" />
          {t("attach")}
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={CHAT_FILE_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label={t("attach")}
          onChange={(event) => {
            if (event.target.files?.length) void addFiles(event.target.files);
            event.target.value = "";
          }}
        />
        {people.length > 0 && (
          <button type="button" className={chip} onClick={() => startMark("@")}>
            <AtSignIcon aria-hidden className="size-3.5" />
            {t("mention")}
          </button>
        )}
        {contacts.length > 0 && (
          <button type="button" className={chip} onClick={() => startMark("#")}>
            <ContactIcon aria-hidden className="size-3.5" />
            {t("contact")}
          </button>
        )}
        {mode === "edit" && (
          <button type="button" className={cn(chip, "ml-auto")} onClick={() => onCancel?.()}>
            {t("cancelEdit")}
          </button>
        )}
      </div>

      {showWhen && (
        <div className="max-w-sm">
          <DateTimePicker
            id={`${fieldId}-when`}
            value={draft.occurredAt}
            onValueChange={(value) => update({ occurredAt: value })}
            timeLabel={t("time")}
            invalid={Boolean(occurredAtProblem(draft.occurredAt, new Date()))}
          />
        </div>
      )}

      {problem && (
        <p role="alert" className="text-xs text-pink">
          {problem}
        </p>
      )}
    </div>
  );
}

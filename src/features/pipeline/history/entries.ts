import { normalizeText } from "@/features/search/search-logic";
import type { Json } from "@/types/database";
import type { ComposerContact, ComposerMention } from "./entry-text";

/**
 * Entries people write into a deal's history (33.1): what they are, who may
 * change them, how the timeline filters and searches them and how a written
 * draft waits for the next time. Pure; the rows are contact_activities.
 */

/** The kinds offered when writing, the first one by default. */
export const ENTRY_TYPES = ["note", "call", "meeting", "email", "other"] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

/** Kinds people write themselves; the rest (a move, a sent e-mail) the app logs. */
const WRITTEN_TYPES = new Set<string>(["note", "call", "meeting", "email", "sms", "other"]);

export function isEntryType(value: unknown): value is EntryType {
  return typeof value === "string" && (ENTRY_TYPES as readonly string[]).includes(value);
}

/** Whether a history row was written by a person (an entry), not logged by the app. */
export function isWrittenEntry(type: string): boolean {
  return WRITTEN_TYPES.has(type);
}

/** The longest text of an entry (contact_activities_content_length). */
export const ENTRY_MAX = 5000;
/** An entry folds after this many lines, with "Show all". */
export const ENTRY_COLLAPSE_LINES = 6;
/** A moment this far ahead is still "now" (clocks differ); the database allows five minutes. */
export const ENTRY_FUTURE_SLACK_MS = 60_000;

export const ENTRY_FILES_MAX = 5;
export const ENTRY_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** The private bucket of the files of entries: <space>/<deal>/<id>/<name>. */
export const ENTRY_FILES_BUCKET = "deal-entry-files";

/** A file of an entry as the row keeps it. */
export type EntryFile = { path: string; name: string; size: number; type: string };

/** The files of a row, only well-formed ones (the database checks the same). */
export function entryFiles(value: Json | undefined): EntryFile[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const { path, name, size, type } = item as Record<string, Json | undefined>;
    return typeof path === "string" &&
      typeof name === "string" &&
      typeof size === "number" &&
      typeof type === "string"
      ? [{ path, name, size, type }]
      : [];
  });
}

/** The folder of a deal's files; every file of an entry lies under it. */
export function entryFilePath(space: string, deal: string, fileId: string, name: string): string {
  const safe =
    name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+/, "")
      .slice(-120) || "soubor";
  return `${space}/${deal}/${fileId}/${safe}`;
}

/** Whether a path is one of this deal's files (never another folder). */
export function isDealFilePath(path: string, space: string, deal: string): boolean {
  const parts = path.split("/");
  return (
    parts.length === 4 &&
    parts[0] === space &&
    parts[1] === deal &&
    parts.every((part) => part.length > 0 && part !== "." && part !== "..") &&
    !path.includes("..")
  );
}

/** The author and the owner of the space change and delete an entry; nobody else. */
export function canManageEntry(
  entry: { actor_id: string | null },
  viewer: { userId: string; isOwner: boolean; canWrite: boolean },
): boolean {
  if (!viewer.canWrite) return false;
  return viewer.isOwner || (entry.actor_id !== null && entry.actor_id === viewer.userId);
}

/** Why a chosen moment cannot be the moment of an entry: it has not happened yet. */
export function occurredAtProblem(occurredAt: string | null, now: Date): "future" | null {
  if (!occurredAt) return null;
  const at = Date.parse(occurredAt);
  if (!Number.isFinite(at)) return null;
  return at > now.getTime() + ENTRY_FUTURE_SLACK_MS ? "future" : null;
}

// ---------------------------------------------------------------------------
// The timeline's filter and search
// ---------------------------------------------------------------------------

export const HISTORY_FILTERS = ["all", "entries", "changes"] as const;
export type HistoryFilter = (typeof HISTORY_FILTERS)[number];

export function isHistoryFilter(value: unknown): value is HistoryFilter {
  return typeof value === "string" && (HISTORY_FILTERS as readonly string[]).includes(value);
}

/** Whether an item of the timeline stays under the filter: entries are what people wrote. */
export function passesFilter(filter: HistoryFilter, written: boolean): boolean {
  if (filter === "entries") return written;
  if (filter === "changes") return !written;
  return true;
}

/** Whether a text has every word of the query, without diacritics and case. */
export function matchesQuery(text: string, query: string): boolean {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = normalizeText(text);
  return words.every((word) => haystack.includes(word));
}

// ---------------------------------------------------------------------------
// The draft of each deal: what was written and not saved yet
// ---------------------------------------------------------------------------

export type EntryDraft = {
  text: string;
  type: EntryType;
  /** "It happened another time"; null = now. */
  occurredAt: string | null;
  mentions: ComposerMention[];
  contacts: ComposerContact[];
};

export const EMPTY_DRAFT: EntryDraft = {
  text: "",
  type: "note",
  occurredAt: null,
  mentions: [],
  contacts: [],
};

/** A draft older than this is no longer what the person was writing. */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function draftKey(userId: string, dealId: string): string {
  return `gradus.dealEntry.${userId}.${dealId}`;
}

/** Whether there is anything to keep (an empty draft is removed instead). */
export function isDraftEmpty(draft: EntryDraft): boolean {
  return draft.text.trim() === "";
}

export function serializeDraft(draft: EntryDraft, now: Date): string {
  return JSON.stringify({ ...draft, savedAt: now.toISOString() });
}

/** A stored draft, or null when it is missing, broken or too old. */
export function parseDraft(raw: string | null, now: Date): EntryDraft | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.text !== "string" || !record.text.trim()) return null;
  const savedAt = typeof record.savedAt === "string" ? Date.parse(record.savedAt) : NaN;
  if (!Number.isFinite(savedAt) || now.getTime() - savedAt > DRAFT_MAX_AGE_MS) return null;
  const list = <T>(items: unknown, ok: (item: Record<string, unknown>) => T | null): T[] =>
    Array.isArray(items)
      ? items.flatMap((item) =>
          item && typeof item === "object" ? (ok(item as Record<string, unknown>) ?? []) : [],
        )
      : [];
  return {
    text: record.text.slice(0, ENTRY_MAX),
    type: isEntryType(record.type) ? record.type : "note",
    occurredAt:
      typeof record.occurredAt === "string" && Number.isFinite(Date.parse(record.occurredAt))
        ? record.occurredAt
        : null,
    mentions: list(record.mentions, (item) =>
      typeof item.member === "string" && typeof item.label === "string"
        ? { member: item.member, label: item.label }
        : null,
    ),
    contacts: list(record.contacts, (item) =>
      typeof item.contact === "string" && typeof item.label === "string"
        ? { contact: item.contact, label: item.label }
        : null,
    ),
  };
}

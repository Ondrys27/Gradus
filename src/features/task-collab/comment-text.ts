import {
  decodeMentions,
  encodeMentions,
  mentionsIn,
  type ComposerMention,
} from "@/features/chat/logic";
import { safeHref } from "@/features/pipeline/history/entry-text";

/**
 * The text of a comment of a task (34.2). A colleague is stored as
 * "<@user id>" and a record of the company as "<#contact:id>", "<#deal:id>" or
 * "<#note:id>", so a rename never breaks them; the composer shows "@Jana" and
 * "#Novák s.r.o.". Simple formatting as in a deal's history: "- " bullets,
 * **bold**, [text](address) and bare addresses. Pure, shared by the composer,
 * the thread, Grady's tools and the tests.
 */

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MENTION = new RegExp(`<@(${UUID})>`, "gi");
const RECORD = new RegExp(`<#(?:(contact|deal|note):)?(${UUID})>`, "gi");

export const RECORD_KINDS = ["contact", "deal", "note"] as const;
export type CommentRecordKind = (typeof RECORD_KINDS)[number];
export type CommentRecord = { kind: CommentRecordKind; id: string };
/** A record picked in the composer: what the text shows ("#Novák") and which record. */
export type ComposerRecord = CommentRecord & { label: string };

export { mentionsIn };
export type { ComposerMention };

export function recordToken(record: CommentRecord): string {
  return `<#${record.kind}:${record.id}>`;
}

/** The records a text names, once each. */
export function recordsIn(text: string): CommentRecord[] {
  const out = new Map<string, CommentRecord>();
  for (const match of text.matchAll(RECORD)) {
    const kind = (match[1]?.toLowerCase() ?? "contact") as CommentRecordKind;
    const id = match[2]!.toLowerCase();
    out.set(`${kind}:${id}`, { kind, id });
  }
  return [...out.values()];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The text to store: picked "@Name" and "#Name" become their tokens (longer names first). */
export function encodeComment(
  text: string,
  mentions: readonly ComposerMention[],
  records: readonly ComposerRecord[],
): string {
  let out = encodeMentions(text, mentions);
  const sorted = [...records].sort((a, b) => b.label.length - a.label.length);
  for (const item of sorted) {
    if (!item.label) continue;
    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}_])#${escapeRegExp(item.label)}(?![\\p{L}\\p{N}_])`,
      "gu",
    );
    out = out.replace(pattern, (_, lead: string) => `${lead}${recordToken(item)}`);
  }
  return out.trim();
}

/** A stored text back in the composer (editing). */
export function decodeComment(
  stored: string,
  personName: (userId: string) => string,
  recordName: (record: CommentRecord) => string,
): { text: string; mentions: ComposerMention[]; records: ComposerRecord[] } {
  const people = decodeMentions(stored, personName);
  const records = new Map<string, ComposerRecord>();
  const text = people.text.replace(RECORD, (_, rawKind: string | undefined, rawId: string) => {
    const record = {
      kind: (rawKind?.toLowerCase() ?? "contact") as CommentRecordKind,
      id: rawId.toLowerCase(),
    };
    const label = recordName(record);
    records.set(`${record.kind}:${record.id}`, { ...record, label });
    return `#${label}`;
  });
  return { text, mentions: people.mentions, records: [...records.values()] };
}

/** The text as a person reads it, for e-mails, Grady and the connector: "@Jana", "#Novák". */
export function plainComment(
  stored: string,
  personName: (userId: string) => string,
  recordName: (record: CommentRecord) => string,
): string {
  return stored
    .replace(MENTION, (_, id: string) => `@${personName(id.toLowerCase())}`)
    .replace(
      RECORD,
      (_, kind: string | undefined, id: string) =>
        `#${recordName({ kind: (kind?.toLowerCase() ?? "contact") as CommentRecordKind, id: id.toLowerCase() })}`,
    );
}

/** The "#…" being typed right before the caret, for the record suggestions. */
export function recordQueryAt(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)#([^\s#]{0,30})$/u.exec(before);
  if (!match) return null;
  return { start: caret - match[2]!.length - 1, query: match[2]! };
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export type CommentInline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "link"; text: string; href: string }
  | { type: "mention"; userId: string }
  | { type: "record"; record: CommentRecord };

export type CommentBlock =
  { type: "paragraph"; lines: CommentInline[][] } | { type: "bullets"; items: CommentInline[][] };

const BULLET = /^\s*[-*•]\s+/;
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;

export function parseCommentLine(line: string): CommentInline[] {
  type Mark = { start: number; end: number; inline: CommentInline };
  const marks: Mark[] = [];
  const free = (start: number, end: number) =>
    !marks.some((mark) => start < mark.end && end > mark.start);
  const add = (pattern: RegExp, make: (match: RegExpMatchArray) => CommentInline | null) => {
    for (const match of line.matchAll(pattern)) {
      const start = match.index!;
      const end = start + match[0].length;
      if (!free(start, end)) continue;
      const inline = make(match);
      if (inline) marks.push({ start, end, inline });
    }
  };
  add(new RegExp(MENTION.source, "gi"), (m) => ({ type: "mention", userId: m[1]!.toLowerCase() }));
  add(new RegExp(RECORD.source, "gi"), (m) => ({
    type: "record",
    record: {
      kind: (m[1]?.toLowerCase() ?? "contact") as CommentRecordKind,
      id: m[2]!.toLowerCase(),
    },
  }));
  add(/\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g, (m) => {
    const href = safeHref(m[2]!);
    return href ? { type: "link", text: m[1]!, href } : null;
  });
  add(/\*\*([^*\n]{1,500}?)\*\*/g, (m) => ({ type: "bold", text: m[1]! }));
  add(URL_PATTERN, (m) => {
    const href = safeHref(m[0]);
    return href ? { type: "link", text: m[0], href } : null;
  });
  marks.sort((a, b) => a.start - b.start);
  const out: CommentInline[] = [];
  let at = 0;
  for (const mark of marks) {
    if (mark.start > at) out.push({ type: "text", text: line.slice(at, mark.start) });
    out.push(mark.inline);
    at = mark.end;
  }
  if (at < line.length) out.push({ type: "text", text: line.slice(at) });
  return out;
}

export function parseComment(text: string): CommentBlock[] {
  const blocks: CommentBlock[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const last = blocks[blocks.length - 1];
    if (BULLET.test(line)) {
      const item = parseCommentLine(line.replace(BULLET, ""));
      if (last?.type === "bullets") last.items.push(item);
      else blocks.push({ type: "bullets", items: [item] });
    } else if (line.trim() === "") {
      if (last && !(last.type === "paragraph" && last.lines.length === 0)) {
        blocks.push({ type: "paragraph", lines: [] });
      }
    } else if (last?.type === "paragraph") {
      last.lines.push(parseCommentLine(line));
    } else {
      blocks.push({ type: "paragraph", lines: [parseCommentLine(line)] });
    }
  }
  return blocks.filter((block) => block.type === "bullets" || block.lines.length > 0);
}

/** Where a record chip opens. */
export function commentRecordHref(record: CommentRecord): string {
  switch (record.kind) {
    case "contact":
      return `/app/kontakty/${record.id}`;
    case "deal":
      return `/app/pipeline?deal=${record.id}`;
    case "note":
      return `/app/poznamky?note=${record.id}`;
  }
}

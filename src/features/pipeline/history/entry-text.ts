import {
  decodeMentions,
  encodeMentions,
  mentionsIn,
  type ComposerMention,
} from "@/features/chat/logic";

/**
 * The text of an entry in a deal's history (33.1). A colleague is stored as
 * "<@user id>" and a contact of the deal as "<#contact id>", so a rename never
 * breaks them; the composer shows "@Jana Nová" and "#Novák s.r.o.". Simple
 * formatting by Markdown shortcuts: lines starting with "- " (or "* ", "• ")
 * are bullets, **bold**, [text](address) and bare addresses are links. Pure,
 * shared by the composer, the timeline and the tests.
 */

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CONTACT = new RegExp(`<#(${UUID})>`, "gi");
const MENTION = new RegExp(`<@(${UUID})>`, "gi");

export { mentionsIn };
export type { ComposerMention };

/** A contact picked in the composer: what the text shows ("#Novák") and which contact. */
export type ComposerContact = { contact: string; label: string };

export function contactToken(contact: string): string {
  return `<#${contact}>`;
}

/** The contacts a text names, once each. */
export function contactsIn(text: string): string[] {
  const out = new Set<string>();
  for (const match of text.matchAll(CONTACT)) out.add(match[1]!.toLowerCase());
  return [...out];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The text to store: picked "@Name" and "#Name" become their tokens (longer names first). */
export function encodeEntry(
  text: string,
  mentions: readonly ComposerMention[],
  contacts: readonly ComposerContact[],
): string {
  let out = encodeMentions(text, mentions);
  const sorted = [...contacts].sort((a, b) => b.label.length - a.label.length);
  for (const item of sorted) {
    if (!item.label) continue;
    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}_])#${escapeRegExp(item.label)}(?![\\p{L}\\p{N}_])`,
      "gu",
    );
    out = out.replace(pattern, (_, lead: string) => `${lead}${contactToken(item.contact)}`);
  }
  return out.trim();
}

/** A stored text back in the composer (editing): tokens as "@Name" / "#Name" and who they are. */
export function decodeEntry(
  stored: string,
  personName: (userId: string) => string,
  contactName: (contactId: string) => string,
): { text: string; mentions: ComposerMention[]; contacts: ComposerContact[] } {
  const people = decodeMentions(stored, personName);
  const contacts = new Map<string, ComposerContact>();
  const text = people.text.replace(CONTACT, (_, raw: string) => {
    const contact = raw.toLowerCase();
    const label = contactName(contact);
    contacts.set(contact, { contact, label });
    return `#${label}`;
  });
  return { text, mentions: people.mentions, contacts: [...contacts.values()] };
}

/** The "#…" being typed right before the caret, for the contact suggestions. */
export function contactQueryAt(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)#([^\s#]{0,30})$/u.exec(before);
  if (!match) return null;
  return { start: caret - match[2]!.length - 1, query: match[2]! };
}

/** The text as a person reads it, for search and previews: "@Jana", "#Novák". */
export function plainEntry(
  stored: string,
  personName: (userId: string) => string,
  contactName: (contactId: string) => string,
): string {
  return stored
    .replace(MENTION, (_, id: string) => `@${personName(id.toLowerCase())}`)
    .replace(CONTACT, (_, id: string) => `#${contactName(id.toLowerCase())}`);
}

// ---------------------------------------------------------------------------
// Formatting: bullets, bold, links
// ---------------------------------------------------------------------------

export type Inline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "link"; text: string; href: string }
  | { type: "mention"; userId: string }
  | { type: "contact"; contactId: string };

export type Block =
  { type: "paragraph"; lines: Inline[][] } | { type: "bullets"; items: Inline[][] };

const BULLET = /^\s*[-*•]\s+/;
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;

/** Only web and e-mail addresses are links; anything else stays text. */
export function safeHref(href: string): string | null {
  const value = href.trim();
  if (/^mailto:[^\s]+@[^\s]+$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** One line cut into text, bold, links, mentions and contacts. */
export function parseInline(line: string): Inline[] {
  type Mark = { start: number; end: number; inline: Inline };
  const marks: Mark[] = [];
  const free = (start: number, end: number) =>
    !marks.some((mark) => start < mark.end && end > mark.start);
  const add = (pattern: RegExp, make: (match: RegExpMatchArray) => Inline | null) => {
    for (const match of line.matchAll(pattern)) {
      const start = match.index!;
      const end = start + match[0].length;
      if (!free(start, end)) continue;
      const inline = make(match);
      if (inline) marks.push({ start, end, inline });
    }
  };
  add(new RegExp(MENTION.source, "gi"), (m) => ({ type: "mention", userId: m[1]!.toLowerCase() }));
  add(new RegExp(CONTACT.source, "gi"), (m) => ({
    type: "contact",
    contactId: m[1]!.toLowerCase(),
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
  const out: Inline[] = [];
  let at = 0;
  for (const mark of marks) {
    if (mark.start > at) out.push({ type: "text", text: line.slice(at, mark.start) });
    out.push(mark.inline);
    at = mark.end;
  }
  if (at < line.length) out.push({ type: "text", text: line.slice(at) });
  return out;
}

/** The text as blocks: paragraphs (with their line breaks) and bullet lists. */
export function parseEntry(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const last = blocks[blocks.length - 1];
    if (BULLET.test(line)) {
      const item = parseInline(line.replace(BULLET, ""));
      if (last?.type === "bullets") last.items.push(item);
      else blocks.push({ type: "bullets", items: [item] });
    } else if (line.trim() === "") {
      // An empty line ends a paragraph; several in a row are one break.
      if (last && !(last.type === "paragraph" && last.lines.length === 0)) {
        blocks.push({ type: "paragraph", lines: [] });
      }
    } else if (last?.type === "paragraph") {
      last.lines.push(parseInline(line));
    } else {
      blocks.push({ type: "paragraph", lines: [parseInline(line)] });
    }
  }
  return blocks.filter((block) => block.type === "bullets" || block.lines.length > 0);
}

/**
 * Shift+Enter on a bullet line starts the next bullet ("- "), Shift+Enter on
 * an empty bullet ends the list. Returns the new text and caret, or null when
 * the line is no bullet (a plain line break then).
 */
export function continueBullet(
  text: string,
  caret: number,
): { text: string; caret: number } | null {
  const lineStart = text.lastIndexOf("\n", caret - 1) + 1;
  const line = text.slice(lineStart, caret);
  const bullet = /^(\s*[-*•]\s+)/.exec(line);
  if (!bullet) return null;
  if (line.trim() === bullet[1]!.trim()) {
    const next = text.slice(0, lineStart) + text.slice(caret);
    return { text: next, caret: lineStart };
  }
  const insert = `\n${bullet[1]}`;
  return { text: text.slice(0, caret) + insert + text.slice(caret), caret: caret + insert.length };
}

/** Lines a text takes in the timeline, a long line counted as it wraps (about 80 characters). */
export function visualLines(text: string, perLine = 80): number {
  return text
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

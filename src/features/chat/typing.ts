import type { ChatChannel } from "./types";

/**
 * "Typing…" in Messages (32.3), the rules without React or Realtime. Each
 * conversation has a private broadcast channel `chat-typing:<id>`: a member
 * who types says so at most once in two seconds, and once more with
 * `typing: false` after sending or clearing the field; whoever hears it shows
 * the name for four seconds after the last word. Nothing is stored. The
 * database lets only members of the conversation hear it and only those who
 * show their online status send it (chat_typing_topic_allowed).
 */

/** While typing, a member says so at most this often. */
export const TYPING_SEND_MS = 2_000;
/** A name stays this long after the last word heard. */
export const TYPING_TTL_MS = 4_000;
/** The conversations of the list a tab listens to at most (the newest; the open one always). */
export const TYPING_MAX_CHANNELS = 25;
export const TYPING_EVENT = "typing";

export const typingTopic = (channelId: string) => `chat-typing:${channelId}`;

export type TypingPayload = { member: string; typing: boolean };

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What one broadcast says, or null when it is not a typing message (anything else is ignored). */
export function parseTypingPayload(raw: unknown): TypingPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const { member, typing } = raw as Record<string, unknown>;
  if (typeof member !== "string" || !TOKEN.test(member) || typeof typing !== "boolean") return null;
  return { member: member.toLowerCase(), typing };
}

/** Who types where: conversation → member → until when the name shows. */
export type TypingState = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** The state after one message heard on a conversation's channel; one's own tabs never show. */
export function applyTyping(
  state: TypingState,
  channelId: string,
  payload: TypingPayload,
  me: string,
  now: number,
): TypingState {
  if (payload.member === me.toLowerCase()) return state;
  const current = state[channelId] ?? {};
  if (payload.typing) {
    return { ...state, [channelId]: { ...current, [payload.member]: now + TYPING_TTL_MS } };
  }
  if (!(payload.member in current)) return state;
  const rest = { ...current };
  delete rest[payload.member];
  return { ...state, [channelId]: rest };
}

/** A member who sent a message stops typing there at once. */
export function stopTyping(state: TypingState, channelId: string, member: string | null): TypingState {
  if (!member || !state[channelId]?.[member]) return state;
  const rest = { ...state[channelId] };
  delete rest[member];
  return { ...state, [channelId]: rest };
}

/** The state without names whose time ran out (the same object when nothing did). */
export function pruneTyping(state: TypingState, now: number): TypingState {
  let changed = false;
  const next: Record<string, Record<string, number>> = {};
  for (const [channelId, members] of Object.entries(state)) {
    const live: Record<string, number> = {};
    for (const [member, until] of Object.entries(members)) {
      if (until > now) live[member] = until;
      else changed = true;
    }
    if (Object.keys(live).length > 0) next[channelId] = live;
    else if (Object.keys(members).length > 0) changed = true;
  }
  return changed ? next : state;
}

/** The members typing in a conversation now, in the order they started. */
export function typistsIn(state: TypingState, channelId: string | null, now: number): string[] {
  if (!channelId) return [];
  return Object.entries(state[channelId] ?? {})
    .filter(([, until]) => until > now)
    .map(([member]) => member);
}

/** When the next name runs out, or null when nobody types. */
export function nextExpiry(state: TypingState, now: number): number | null {
  let next: number | null = null;
  for (const members of Object.values(state)) {
    for (const until of Object.values(members)) {
      if (until > now && (next === null || until < next)) next = until;
    }
  }
  return next;
}

/** Whether a key press should be told now: the first one, then once in TYPING_SEND_MS. */
export function shouldSendTyping(lastSentAt: number | null, now: number): boolean {
  return lastSentAt === null || now - lastSentAt >= TYPING_SEND_MS;
}

/**
 * The conversations a tab listens to: the open one and the newest of the
 * list (pinned first, as the list shows them), never archived ones (nobody
 * writes there), at most TYPING_MAX_CHANNELS; sorted, so the same list keeps
 * the same channels.
 */
export function typingChannels(sorted: readonly ChatChannel[], open: string | null): string[] {
  const ids = new Set<string>();
  if (open && sorted.some((channel) => channel.id === open && !channel.archived)) ids.add(open);
  for (const channel of sorted) {
    if (ids.size >= TYPING_MAX_CHANNELS) break;
    if (!channel.archived) ids.add(channel.id);
  }
  return [...ids].sort();
}

/** How the names are said: "Honza is typing", "Honza and Iveta are typing", "Honza, Iveta and 2 more". */
export type TypingLabel =
  | { key: "one"; name: string }
  | { key: "two"; a: string; b: string }
  | { key: "many"; a: string; b: string; count: number };

export function typingLabel(names: readonly string[]): TypingLabel | null {
  const [a, b] = names;
  if (!a) return null;
  if (!b) return { key: "one", name: a };
  if (names.length === 2) return { key: "two", a, b };
  return { key: "many", a, b, count: names.length - 2 };
}

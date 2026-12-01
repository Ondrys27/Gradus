import { describe, expect, it } from "vitest";
import {
  applyTyping,
  nextExpiry,
  parseTypingPayload,
  pruneTyping,
  shouldSendTyping,
  stopTyping,
  TYPING_MAX_CHANNELS,
  TYPING_SEND_MS,
  TYPING_TTL_MS,
  typingChannels,
  typingLabel,
  typistsIn,
  type TypingState,
} from "./typing";
import type { ChatChannel } from "./types";

const ME = "11111111-1111-4111-8111-111111111111";
const HONZA = "22222222-2222-4222-8222-222222222222";
const IVETA = "33333333-3333-4333-8333-333333333333";
const C1 = "c1";

function channel(id: string, archived = false): ChatChannel {
  return {
    id,
    kind: "group",
    name: id,
    color: null,
    groupId: null,
    archived,
    mutedAll: false,
    muted: false,
    pinnedAt: null,
    lastReadAt: null,
    peer: null,
    memberCount: 2,
    createdAt: "2026-12-01T00:00:00Z",
    last: null,
    unread: 0,
    mentioned: false,
  };
}

describe("parseTypingPayload", () => {
  it("takes only a member token and a flag", () => {
    expect(parseTypingPayload({ member: HONZA.toUpperCase(), typing: true })).toEqual({ member: HONZA, typing: true });
    expect(parseTypingPayload({ member: "Honza", typing: true })).toBeNull();
    expect(parseTypingPayload({ member: HONZA })).toBeNull();
    expect(parseTypingPayload(null)).toBeNull();
    expect(parseTypingPayload("typing")).toBeNull();
  });
});

describe("who types", () => {
  it("shows a name for four seconds after the last word", () => {
    let state: TypingState = {};
    state = applyTyping(state, C1, { member: HONZA, typing: true }, ME, 1_000);
    expect(typistsIn(state, C1, 1_000)).toEqual([HONZA]);
    expect(typistsIn(state, C1, 1_000 + TYPING_TTL_MS - 1)).toEqual([HONZA]);
    expect(typistsIn(state, C1, 1_000 + TYPING_TTL_MS)).toEqual([]);
    // Another word keeps it.
    state = applyTyping(state, C1, { member: HONZA, typing: true }, ME, 3_000);
    expect(typistsIn(state, C1, 1_000 + TYPING_TTL_MS)).toEqual([HONZA]);
    expect(nextExpiry(state, 3_000)).toBe(3_000 + TYPING_TTL_MS);
  });

  it("drops a name at once when the message is sent", () => {
    let state = applyTyping({}, C1, { member: HONZA, typing: true }, ME, 0);
    state = applyTyping(state, C1, { member: IVETA, typing: true }, ME, 0);
    expect(typistsIn(state, C1, 10)).toEqual([HONZA, IVETA]);
    state = applyTyping(state, C1, { member: HONZA, typing: false }, ME, 20);
    expect(typistsIn(state, C1, 30)).toEqual([IVETA]);
    state = stopTyping(state, C1, IVETA);
    expect(typistsIn(state, C1, 30)).toEqual([]);
  });

  it("never shows one's own other tabs", () => {
    const state = applyTyping({}, C1, { member: ME, typing: true }, ME.toUpperCase(), 0);
    expect(typistsIn(state, C1, 1)).toEqual([]);
  });

  it("prunes what ran out and keeps the same object otherwise", () => {
    const state = applyTyping({}, C1, { member: HONZA, typing: true }, ME, 0);
    expect(pruneTyping(state, 1)).toBe(state);
    expect(pruneTyping(state, TYPING_TTL_MS)).toEqual({});
    expect(nextExpiry({}, 0)).toBeNull();
  });
});

describe("sending", () => {
  it("tells the first key press, then at most once in two seconds", () => {
    expect(shouldSendTyping(null, 0)).toBe(true);
    expect(shouldSendTyping(0, TYPING_SEND_MS - 1)).toBe(false);
    expect(shouldSendTyping(0, TYPING_SEND_MS)).toBe(true);
  });
});

describe("typingChannels", () => {
  it("listens to the open one and the newest, never archived ones", () => {
    const list = Array.from({ length: TYPING_MAX_CHANNELS + 5 }, (_, index) => channel(`c${String(index).padStart(2, "0")}`));
    const open = list[TYPING_MAX_CHANNELS + 2]!.id;
    const picked = typingChannels(list, open);
    expect(picked).toHaveLength(TYPING_MAX_CHANNELS);
    expect(picked).toContain(open);
    expect(typingChannels([channel("a", true), channel("b")], "a")).toEqual(["b"]);
  });
});

describe("typingLabel", () => {
  it("names one, two, or two and how many more", () => {
    expect(typingLabel([])).toBeNull();
    expect(typingLabel(["Honza"])).toEqual({ key: "one", name: "Honza" });
    expect(typingLabel(["Honza", "Iveta"])).toEqual({ key: "two", a: "Honza", b: "Iveta" });
    expect(typingLabel(["Honza", "Iveta", "Pavel", "Eva"])).toEqual({ key: "many", a: "Honza", b: "Iveta", count: 2 });
  });
});

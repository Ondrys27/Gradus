import { describe, expect, it } from "vitest";
import {
  DRAFT_MAX_AGE_MS,
  EMPTY_DRAFT,
  canManageEntry,
  draftKey,
  entryFilePath,
  entryFiles,
  isDealFilePath,
  isDraftEmpty,
  isWrittenEntry,
  matchesQuery,
  occurredAtProblem,
  parseDraft,
  passesFilter,
  serializeDraft,
} from "./entries";

const SPACE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DEAL = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FILE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("what an entry is", () => {
  it("tells what people wrote from what the app logged", () => {
    for (const type of ["note", "call", "meeting", "email", "sms", "other"]) {
      expect(isWrittenEntry(type)).toBe(true);
    }
    expect(isWrittenEntry("email_sent")).toBe(false);
    expect(isWrittenEntry("move")).toBe(false);
  });

  it("lets only the author and the owner change an entry, and only with the right to write", () => {
    const entry = { actor_id: "jana" };
    expect(canManageEntry(entry, { userId: "jana", isOwner: false, canWrite: true })).toBe(true);
    expect(canManageEntry(entry, { userId: "petr", isOwner: false, canWrite: true })).toBe(false);
    expect(canManageEntry(entry, { userId: "owner", isOwner: true, canWrite: true })).toBe(true);
    expect(canManageEntry(entry, { userId: "jana", isOwner: false, canWrite: false })).toBe(false);
    expect(
      canManageEntry({ actor_id: null }, { userId: "jana", isOwner: false, canWrite: true }),
    ).toBe(false);
  });

  it("refuses a moment that has not happened yet, with a minute for clocks", () => {
    const now = new Date("2026-12-02T14:00:00Z");
    expect(occurredAtProblem(null, now)).toBeNull();
    expect(occurredAtProblem("2026-12-01T09:00:00Z", now)).toBeNull();
    expect(occurredAtProblem("2026-12-02T14:00:30Z", now)).toBeNull();
    expect(occurredAtProblem("2026-12-02T15:00:00Z", now)).toBe("future");
  });
});

describe("files of an entry", () => {
  it("puts a file into the deal's folder with a safe name", () => {
    const path = entryFilePath(SPACE, DEAL, FILE, "Nabídka č. 1 (final).pdf");
    expect(path).toBe(`${SPACE}/${DEAL}/${FILE}/Nabidka-c.-1-final-.pdf`);
    expect(isDealFilePath(path, SPACE, DEAL)).toBe(true);
    expect(entryFilePath(SPACE, DEAL, FILE, "../../x")).toBe(`${SPACE}/${DEAL}/${FILE}/x`);
  });

  it("never takes a path of another deal, space or folder", () => {
    expect(isDealFilePath(`${SPACE}/${FILE}/${FILE}/a.pdf`, SPACE, DEAL)).toBe(false);
    expect(isDealFilePath(`${DEAL}/${DEAL}/${FILE}/a.pdf`, SPACE, DEAL)).toBe(false);
    expect(isDealFilePath(`${SPACE}/${DEAL}/../a.pdf`, SPACE, DEAL)).toBe(false);
    expect(isDealFilePath(`${SPACE}/${DEAL}/a.pdf`, SPACE, DEAL)).toBe(false);
  });

  it("reads only well-formed files from a row", () => {
    expect(
      entryFiles([
        { path: "a", name: "a.pdf", size: 3, type: "application/pdf" },
        { path: "b", name: "b" },
        "x",
      ]),
    ).toEqual([{ path: "a", name: "a.pdf", size: 3, type: "application/pdf" }]);
    expect(entryFiles(null)).toEqual([]);
  });
});

describe("the timeline's filter and search", () => {
  it("shows entries, changes or both", () => {
    expect(passesFilter("all", true)).toBe(true);
    expect(passesFilter("all", false)).toBe(true);
    expect(passesFilter("entries", true)).toBe(true);
    expect(passesFilter("entries", false)).toBe(false);
    expect(passesFilter("changes", true)).toBe(false);
    expect(passesFilter("changes", false)).toBe(true);
  });

  it("finds every word without diacritics and case", () => {
    expect(matchesQuery("Klient chce SLEVU na zimní pneu", "sleva")).toBe(false);
    expect(matchesQuery("Klient chce SLEVU na zimní pneu", "slevu zimni")).toBe(true);
    expect(matchesQuery("cokoli", "  ")).toBe(true);
  });
});

describe("the draft of each deal", () => {
  const now = new Date("2026-12-02T14:00:00Z");

  it("is kept per account and deal and comes back as written", () => {
    expect(draftKey("u1", DEAL)).toBe(`gradus.dealEntry.u1.${DEAL}`);
    const draft = {
      ...EMPTY_DRAFT,
      text: "Chtějí slevu @Jana",
      type: "call" as const,
      mentions: [{ member: "u2", label: "Jana" }],
    };
    expect(parseDraft(serializeDraft(draft, now), now)).toEqual(draft);
  });

  it("drops an empty, broken or old draft", () => {
    expect(isDraftEmpty({ ...EMPTY_DRAFT, text: "  " })).toBe(true);
    expect(parseDraft(null, now)).toBeNull();
    expect(parseDraft("{nope", now)).toBeNull();
    expect(parseDraft(serializeDraft({ ...EMPTY_DRAFT, text: " " }, now), now)).toBeNull();
    const old = serializeDraft(
      { ...EMPTY_DRAFT, text: "staré" },
      new Date(now.getTime() - DRAFT_MAX_AGE_MS - 1),
    );
    expect(parseDraft(old, now)).toBeNull();
  });

  it("repairs what it does not know: an unknown kind is a note, a bad moment is now", () => {
    const raw = JSON.stringify({
      text: "x",
      type: "fax",
      occurredAt: "včera",
      savedAt: now.toISOString(),
    });
    expect(parseDraft(raw, now)).toEqual({ ...EMPTY_DRAFT, text: "x" });
  });
});

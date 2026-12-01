import { describe, expect, it } from "vitest";
import {
  changesSearch,
  commitsMatchWho,
  matchesSearch,
  mergeChanges,
  parseChangesFilters,
  parseWho,
  sourcesFor,
  whoOptions,
  type ChangeItem,
} from "./changes";

const ADMIN = "0b3c7c0e-1d2a-4c3b-8e9f-0a1b2c3d4e5f";

const admin = (at: string, id: number): ChangeItem => ({
  source: "admin",
  key: `admin:${String(id).padStart(12, "0")}`,
  at,
  userId: ADMIN,
  kind: "update",
  target: "settings.ai_caps",
  detail: null,
  ip: null,
});
const deploy = (at: string, version: string, commits = [{ sha: "abc1234", subject: "Fix Žluťoučký kůň", author: "Váša", claude: false, files: 2 }]): ChangeItem => ({
  source: "deploy",
  key: `deploy:${at}:${version}`,
  at,
  version,
  sha: "abc1234def",
  branch: "main",
  commits,
  filesChanged: 2,
  migrations: ["20261224090000_k32_changes_trusted_devices"],
  truncated: false,
  repoUrl: null,
});

describe("the address of the changes", () => {
  it("reads the filters and drops what is not one", () => {
    expect(
      parseChangesFilters({ source: "deploy", who: "claude", q: " kůň%_ ", before: "2026-12-01T10:00:00Z", deploy: "abc1234" }),
    ).toEqual({ source: "deploy", who: "claude", q: "kůň", before: "2026-12-01T10:00:00.000Z", deploy: "abc1234" });
    expect(parseChangesFilters({ source: "x", who: "u:nope", before: "later", deploy: "a b" })).toEqual({
      source: null,
      who: null,
      q: "",
      before: null,
      deploy: null,
    });
    expect(parseWho(`u:${ADMIN.toUpperCase()}`)).toBe(`u:${ADMIN}`);
    expect(parseWho("a: Váša ")).toBe("a:Váša");
    expect(parseWho("a:")).toBeNull();
  });

  it("writes them back with the shared view", () => {
    expect(changesSearch({ source: "system", q: "rates" }, "?period=7d")).toBe("?source=system&q=rates&period=7d");
    expect(changesSearch({})).toBe("");
  });
});

describe("which sources a filter reads", () => {
  it("leaves the system out for a person, and commits only for Claude or an author", () => {
    expect(sourcesFor({ source: null, who: null })).toEqual(["admin", "deploy", "migration", "system"]);
    expect(sourcesFor({ source: null, who: `u:${ADMIN}` })).toEqual(["admin"]);
    expect(sourcesFor({ source: null, who: "claude" })).toEqual(["deploy", "migration"]);
    expect(sourcesFor({ source: "system", who: "claude" })).toEqual([]);
  });

  it("matches Claude Code and authors in a deployment's commits", () => {
    const commits = [
      { sha: "a", subject: "", author: "Ondřej", claude: true, files: 1 },
      { sha: "b", subject: "", author: "Váša", claude: false, files: 1 },
    ];
    expect(commitsMatchWho(commits, "claude")).toBe(true);
    expect(commitsMatchWho(commits, "a:váša")).toBe(true);
    // Ondřej's only commit is Claude Code's: it counts as Claude's, not his.
    expect(commitsMatchWho(commits, "a:Ondřej")).toBe(false);
    expect(commitsMatchWho(commits, null)).toBe(true);
  });

  it("searches commit subjects without diacritics", () => {
    expect(matchesSearch(deploy("2026-12-01T10:00:00.000Z", "abc1234"), "zlutoucky")).toBe(true);
    expect(matchesSearch(admin("2026-12-01T10:00:00.000Z", 1), "ai_caps")).toBe(true);
    expect(matchesSearch(admin("2026-12-01T10:00:00.000Z", 1), "deploy")).toBe(false);
  });
});

describe("mergeChanges", () => {
  it("merges the sources newest first and pages strictly before the last moment", () => {
    const a = [admin("2026-12-01T10:00:03.000Z", 3), admin("2026-12-01T10:00:01.000Z", 1)];
    const d = [deploy("2026-12-01T10:00:02.000Z", "v2"), deploy("2026-12-01T10:00:00.000Z", "v1")];
    const page = mergeChanges([a, d], 2);
    expect(page.items.map((item) => item.at)).toEqual(["2026-12-01T10:00:03.000Z", "2026-12-01T10:00:02.000Z"]);
    expect(page.next).toBe("2026-12-01T10:00:02.000Z");
    expect(mergeChanges([a, d], 10).next).toBeNull();
  });

  it("keeps rows of the same moment on one page, so the next page misses none", () => {
    const at = "2026-12-01T10:00:00.000Z";
    const page = mergeChanges([[admin(at, 1), admin(at, 2), admin(at, 3)], [deploy("2026-11-30T10:00:00.000Z", "v0")]], 1);
    expect(page.items).toHaveLength(3);
    expect(page.next).toBe(at);
  });
});

describe("the person filter's options", () => {
  it("lists administrators, Claude Code once and the authors", () => {
    const options = whoOptions(
      [{ id: ADMIN, name: "Ondřej" }],
      [
        { sha: "a", subject: "", author: "Ondřej", claude: true, files: 1 },
        { sha: "b", subject: "", author: "Váša", claude: false, files: 1 },
        { sha: "c", subject: "", author: "Váša", claude: false, files: 1 },
      ],
    );
    expect(options.map((option) => option.value)).toEqual([`u:${ADMIN}`, "claude", "a:Váša"]);
  });
});

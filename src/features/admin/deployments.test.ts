import { describe, expect, it } from "vitest";
import {
  coAuthorsOf,
  commitPeople,
  commitUrl,
  isClaudeCommit,
  MAX_DEPLOY_COMMITS,
  parseManifest,
  storedCommits,
} from "./deployments";

const SHA = "4ba68054025fb9b62fa933fb80c482155dc6eddd";

describe("Claude Code's commits", () => {
  it("are told by the author or a Co-Authored-By trailer", () => {
    expect(isClaudeCommit({ author: "Ondřej Otava", coAuthors: ["Claude Opus 5.5 <noreply@anthropic.com>"] })).toBe(true);
    expect(isClaudeCommit({ author: "Claude Code" })).toBe(true);
    expect(isClaudeCommit({ author: "Bot", authorEmail: "noreply@anthropic.com" })).toBe(true);
    expect(isClaudeCommit({ author: "Ondřej Otava", coAuthors: ["Váša <vasa@example.com>"] })).toBe(false);
    expect(isClaudeCommit({ author: "Claudette Novák" })).toBe(false);
  });

  it("trailers are read in any case", () => {
    expect(coAuthorsOf("Fix\n\nco-authored-by: Claude <noreply@anthropic.com>\nCo-Authored-By: Váša <v@x.cz>")).toEqual([
      "Claude <noreply@anthropic.com>",
      "Váša <v@x.cz>",
    ]);
  });
});

describe("parseManifest", () => {
  it("checks and trims what the build wrote", () => {
    const manifest = parseManifest(
      JSON.stringify({
        sha: SHA,
        environment: "production",
        branch: "main",
        builtAt: "2026-12-01T10:00:00Z",
        baseSha: "a108575",
        filesChanged: 12,
        migrations: ["20261224090000_k32_changes_trusted_devices", "../etc/passwd", "20261224090000_k32_changes_trusted_devices"],
        repoUrl: "https://github.com/Ondrys27/Gradus",
        commits: [
          { sha: SHA, subject: `A ${"long ".repeat(60)}\nsubject`, author: "Ondřej Otava", coAuthors: ["Claude <noreply@anthropic.com>"], files: 3 },
          { sha: "a108575", subject: "Mark 32.2 done", author: "Ondřej Otava", files: 1 },
        ],
      }),
    );
    expect(manifest).toMatchObject({
      version: "4ba6805",
      environment: "production",
      baseSha: "a108575",
      filesChanged: 12,
      migrations: ["20261224090000_k32_changes_trusted_devices"],
      repoUrl: "https://github.com/Ondrys27/Gradus",
      truncated: false,
    });
    expect(manifest!.commits[0]!.claude).toBe(true);
    expect(manifest!.commits[0]!.subject.length).toBeLessThanOrEqual(200);
    expect(manifest!.commits[0]!.subject).not.toContain("\n");
    expect(manifest!.commits[1]).toEqual({ sha: "a108575", subject: "Mark 32.2 done", author: "Ondřej Otava", claude: false, files: 1 });
    expect(JSON.stringify(manifest)).not.toContain("anthropic.com");
  });

  it("is null for nothing usable, and drops an odd repository link", () => {
    expect(parseManifest(undefined)).toBeNull();
    expect(parseManifest("{}")).toBeNull();
    expect(parseManifest("not json")).toBeNull();
    expect(parseManifest(JSON.stringify({ sha: SHA, repoUrl: "https://evil.example/x" }))!.repoUrl).toBeNull();
    expect(parseManifest(JSON.stringify({ sha: SHA, environment: "staging" }))!.environment).toBe("development");
  });

  it("keeps at most the commits the table takes and says the list is incomplete", () => {
    const commits = Array.from({ length: MAX_DEPLOY_COMMITS + 5 }, (_, i) => ({
      sha: i.toString(16).padStart(7, "0"),
      subject: "x",
      author: "A",
    }));
    const manifest = parseManifest(JSON.stringify({ sha: SHA, commits }))!;
    expect(manifest.commits).toHaveLength(MAX_DEPLOY_COMMITS);
    expect(manifest.truncated).toBe(true);
  });
});

describe("commits for the list", () => {
  it("link only to a repository anyone can open", () => {
    expect(commitUrl("https://github.com/Ondrys27/Gradus", SHA)).toBe(`https://github.com/Ondrys27/Gradus/commit/${SHA}`);
    expect(commitUrl(null, SHA)).toBeNull();
    expect(commitUrl("https://github.com/a/b", "nope")).toBeNull();
  });

  it("name Claude Code with a count, then the authors by count", () => {
    const people = commitPeople([
      { sha: "a", subject: "", author: "Ondřej", claude: true, files: 1 },
      { sha: "b", subject: "", author: "Váša", claude: false, files: 1 },
      { sha: "c", subject: "", author: "Ondřej", claude: false, files: 1 },
      { sha: "d", subject: "", author: "Ondřej", claude: false, files: 1 },
    ]);
    expect(people).toEqual({ claude: 1, authors: ["Ondřej", "Váša"] });
  });

  it("read stored commits defensively", () => {
    expect(storedCommits([{ sha: "abc1234", subject: "S", author: "A", claude: true, files: 2 }, { sha: 1 }, null])).toEqual([
      { sha: "abc1234", subject: "S", author: "A", claude: true, files: 2 },
    ]);
    expect(storedCommits("x")).toEqual([]);
  });
});

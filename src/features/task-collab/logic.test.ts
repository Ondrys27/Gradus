import { describe, expect, it } from "vitest";
import {
  decodeComment,
  encodeComment,
  parseComment,
  plainComment,
  recordQueryAt,
  recordsIn,
} from "./comment-text";
import { cleanFileName, previewKind, taskFilePath, taskFileProblem, taskFileType } from "./files";
import { linkKind, linkLabel, normalizeLinkUrl, pastedLink } from "./links";
import {
  categoryOf,
  emailLines,
  emailModeOf,
  planDigest,
  planInstant,
  taskPath,
  type PendingNotification,
} from "./notify-logic";

const JANA = "11111111-1111-4111-8111-111111111111";
const DEAL = "22222222-2222-4222-8222-222222222222";
const NOTE = "33333333-3333-4333-8333-333333333333";
const CONTACT = "44444444-4444-4444-8444-444444444444";

describe("links of a task", () => {
  it("reads the kind from the host, as task_link_kind() in the database", () => {
    expect(linkKind("https://drive.google.com/file/d/x/view")).toBe("google_drive");
    expect(linkKind("https://docs.google.com/spreadsheets/d/x")).toBe("google_docs");
    expect(linkKind("https://youtu.be/abc")).toBe("youtube");
    expect(linkKind("https://www.youtube.com/watch?v=abc")).toBe("youtube");
    expect(linkKind("https://www.figma.com/design/x")).toBe("figma");
    expect(linkKind("https://www.canva.com/design/x")).toBe("canva");
    expect(linkKind("https://www.dropbox.com/s/x")).toBe("dropbox");
    expect(linkKind("https://example.com")).toBe("web");
    // Only the host decides: a path that looks like Drive is a web page.
    expect(linkKind("https://example.com/drive.google.com")).toBe("web");
  });

  it("takes only https, adds it when missing and refuses what is no address", () => {
    expect(normalizeLinkUrl("drive.google.com/x")).toEqual({
      ok: true,
      url: "https://drive.google.com/x",
    });
    expect(normalizeLinkUrl("http://example.com")).toEqual({ ok: false, problem: "notHttps" });
    expect(normalizeLinkUrl("javascript:alert(1)")).toEqual({ ok: false, problem: "invalid" });
    expect(normalizeLinkUrl("https://user:pw@example.com")).toEqual({
      ok: false,
      problem: "invalid",
    });
    expect(normalizeLinkUrl("not a link")).toEqual({ ok: false, problem: "invalid" });
    expect(normalizeLinkUrl("localhost")).toEqual({ ok: false, problem: "invalid" });
  });

  it("labels a link without a title by its host and path, and knows a pasted address", () => {
    expect(linkLabel("https://www.example.com/a/b", null)).toBe("example.com/a/b");
    expect(linkLabel("https://example.com/", "  Smlouva ")).toBe("Smlouva");
    expect(pastedLink(" https://youtu.be/abc ")).toBe("https://youtu.be/abc");
    expect(pastedLink("see https://youtu.be/abc")).toBeNull();
    expect(pastedLink("http://example.com")).toBeNull();
  });
});

describe("files of a task", () => {
  it("takes pictures, documents, video and audio up to 25 MB, by type or extension", () => {
    expect(taskFileType({ name: "smlouva.pdf", type: "application/pdf" })).toBe("application/pdf");
    expect(taskFileType({ name: "video.mov", type: "" })).toBe("video/quicktime");
    expect(taskFileType({ name: "klip.mp4", type: "video/mp4" })).toBe("video/mp4");
    expect(taskFileType({ name: "foto.heic", type: "" })).toBe("image/heic");
    expect(taskFileType({ name: "virus.exe", type: "application/x-msdownload" })).toBeNull();
    expect(
      taskFileProblem({ name: "a.pdf", type: "application/pdf", size: 26 * 1024 * 1024 }),
    ).toBe("size");
    expect(taskFileProblem({ name: "a.svg", type: "image/svg+xml", size: 10 })).toBe("type");
    expect(taskFileProblem({ name: "a.png", type: "image/png", size: 10 })).toBeNull();
  });

  it("puts a file into the task's folder with a safe name", () => {
    expect(cleanFileName("../../etc/passwd")).toBe("-.-etc-passwd");
    expect(cleanFileName("..hidden")).toBe("hidden");
    expect(taskFilePath("s", "crm", "t", "f", "Smlouva v1.pdf")).toBe("s/crm/t/f/Smlouva v1.pdf");
    expect(previewKind("image/png")).toBe("image");
    expect(previewKind("application/pdf")).toBe("pdf");
    expect(previewKind("text/plain")).toBeNull();
  });
});

describe("the text of a comment", () => {
  it("stores mentions and records as tokens and reads them back", () => {
    const stored = encodeComment(
      "Ahoj @Jana Nová, mrkni na #Novák s.r.o. a #Ceník",
      [{ member: JANA, label: "Jana Nová" }],
      [
        { kind: "deal", id: DEAL, label: "Novák s.r.o." },
        { kind: "note", id: NOTE, label: "Ceník" },
      ],
    );
    expect(stored).toBe(`Ahoj <@${JANA}>, mrkni na <#deal:${DEAL}> a <#note:${NOTE}>`);
    expect(recordsIn(stored)).toEqual([
      { kind: "deal", id: DEAL },
      { kind: "note", id: NOTE },
    ]);
    // A contact of a deal's history (<#id>) reads as a contact.
    expect(recordsIn(`<#${CONTACT}>`)).toEqual([{ kind: "contact", id: CONTACT }]);
    const decoded = decodeComment(
      stored,
      () => "Jana Nová",
      (record) => (record.kind === "deal" ? "Novák s.r.o." : "Ceník"),
    );
    expect(decoded.text).toBe("Ahoj @Jana Nová, mrkni na #Novák s.r.o. a #Ceník");
    expect(
      plainComment(
        stored,
        () => "Jana",
        (record) => record.kind,
      ),
    ).toBe("Ahoj @Jana, mrkni na #deal a #note");
  });

  it("parses bullets, bold, links and chips", () => {
    const blocks = parseComment(`**Důležité**\n- první <@${JANA}>\n- druhé https://example.com`);
    expect(blocks[0]).toEqual({ type: "paragraph", lines: [[{ type: "bold", text: "Důležité" }]] });
    expect(blocks[1]).toMatchObject({ type: "bullets" });
    const items = (blocks[1] as { items: unknown[][] }).items;
    expect(items[0]).toContainEqual({ type: "mention", userId: JANA });
    expect(items[1]).toContainEqual({
      type: "link",
      text: "https://example.com",
      href: "https://example.com/",
    });
    expect(parseComment("[x](javascript:alert(1))")[0]).toEqual({
      type: "paragraph",
      lines: [[{ type: "text", text: "[x](javascript:alert(1))" }]],
    });
  });

  it("finds the # being typed", () => {
    expect(recordQueryAt("mrkni na #Nov", 13)).toEqual({ start: 9, query: "Nov" });
    expect(recordQueryAt("C#", 2)).toBeNull();
  });
});

describe("notifications by e-mail", () => {
  const row = (
    id: string,
    kind: PendingNotification["kind"],
    task = "t1",
    at = "2026-12-02T10:00:00Z",
  ): PendingNotification => ({
    id,
    user_id: "u",
    kind,
    task_kind: "milestone",
    task_id: task,
    actor_id: "a",
    space_id: "s",
    created_at: at,
  });

  it("mentions are a category of their own; unknown choices fall back", () => {
    expect(categoryOf("task_mention")).toBe("mentions");
    expect(categoryOf("task_comment")).toBe("other");
    expect(emailModeOf("off", "instant")).toBe("off");
    expect(emailModeOf("weekly", "digest")).toBe("digest");
  });

  it("right after a step: at once by task, the rest waits, what is off is skipped", () => {
    const rows = [
      row("1", "task_mention"),
      row("2", "task_comment"),
      row("3", "task_mention", "t2"),
      row("4", "task_assigned", "t2"),
    ];
    const defaults = planInstant(rows, { mentions: "instant", other: "digest" });
    expect([...defaults.instant.entries()]).toEqual([
      ["milestone:t1", ["1"]],
      ["milestone:t2", ["3"]],
    ]);
    expect(defaults.skip).toEqual([]);
    const quiet = planInstant(rows, { mentions: "off", other: "instant" });
    expect(quiet.skip).toEqual(["1", "3"]);
    expect([...quiet.instant.values()].flat()).toEqual(["2", "4"]);
  });

  it("the morning digest takes everything still waiting, except what is off", () => {
    const rows = [row("1", "task_mention"), row("2", "task_due_soon")];
    expect(planDigest(rows, { mentions: "instant", other: "digest" })).toEqual({
      send: ["1", "2"],
      skip: [],
    });
    expect(planDigest(rows, { mentions: "instant", other: "off" })).toEqual({
      send: ["1"],
      skip: ["2"],
    });
  });

  it("one line per task and kind, counted, mentions first", () => {
    const lines = emailLines(
      [
        row("1", "task_comment", "t1", "2026-12-02T10:00:00Z"),
        row("2", "task_comment", "t1", "2026-12-02T10:05:00Z"),
        row("3", "task_mention", "t2"),
      ],
      (r) => (r.task_id === "t1" ? "Video" : "Post"),
      () => "Jana",
    );
    expect(lines.map((line) => [line.kind, line.taskTitle, line.count])).toEqual([
      ["task_mention", "Post", 1],
      ["task_comment", "Video", 2],
    ]);
  });

  it("links to the task where it opens", () => {
    expect(taskPath("crm", "x")).toBe("/app/ukoly-crm?task=x");
    expect(taskPath("milestone", "x")).toBe("/app/ukoly-crm?milestoneTask=x");
    expect(taskPath("owner", "x")).toBe("/app/ukoly-crm?ownerTask=x");
  });
});

import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_IMAGE_MAX_BYTES,
  ATTACHMENT_MAX_FILES,
  ATTACHMENT_VIDEO_MAX_BYTES,
  attachmentContentMatches,
  attachmentMime,
  checkAttachment,
  cleanAttachmentName,
  readStoredAttachments,
  sniffAttachment,
  triageAttachments,
  uploadRequestSchema,
} from "./attachments";

const MB = 1024 * 1024;

function bytes(...parts: (number[] | string)[]): Uint8Array {
  return new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((char) => char.charCodeAt(0)) : part,
    ),
  );
}

/** An ISO media file's start: size, "ftyp", the brand. */
const ftyp = (brand: string) => bytes([0, 0, 0, 0x18], "ftyp", brand, [0, 0, 0, 0]);

const SAMPLES = {
  png: bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]),
  jpeg: bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]),
  gif: bytes("GIF89a", [1, 0, 1, 0]),
  webp: bytes("RIFF", [0x24, 0, 0, 0], "WEBPVP8 "),
  heic: ftyp("heic"),
  mif1: ftyp("mif1"),
  mp4: ftyp("isom"),
  mp42: ftyp("mp42"),
  mov: ftyp("qt  "),
  oldMov: bytes([0, 0, 0, 8], "wide", [0, 0, 0, 0]),
  pdf: bytes("%PDF-1.7"),
  html: bytes("<html><script>"),
};

describe("which files may be attached", () => {
  it("takes the browser's type, its aliases, or the extension when the type is missing", () => {
    expect(attachmentMime({ name: "a.png", type: "image/png" })).toBe("image/png");
    expect(attachmentMime({ name: "a.jpg", type: "image/jpg" })).toBe("image/jpeg");
    expect(attachmentMime({ name: "IMG_0001.HEIC", type: "" })).toBe("image/heic");
    expect(attachmentMime({ name: "clip.mov", type: "application/octet-stream" })).toBe(
      "video/quicktime",
    );
    expect(attachmentMime({ name: "clip.mp4", type: "video/mp4" })).toBe("video/mp4");
    expect(attachmentMime({ name: "screen.webp", type: "image/webp" })).toBe("image/webp");
  });

  it("refuses other types, and a declared type wins over a misleading extension", () => {
    expect(attachmentMime({ name: "doc.pdf", type: "application/pdf" })).toBeNull();
    expect(attachmentMime({ name: "x.png", type: "text/html" })).toBeNull();
    expect(attachmentMime({ name: "image.svg", type: "image/svg+xml" })).toBeNull();
    expect(attachmentMime({ name: "noextension", type: "" })).toBeNull();
    expect(attachmentMime({ name: "video.avi", type: "" })).toBeNull();
  });

  it("holds images to 10 MB and videos to 25 MB", () => {
    expect(
      checkAttachment({ name: "a.png", type: "image/png", size: ATTACHMENT_IMAGE_MAX_BYTES }),
    ).toEqual({
      ok: true,
      mime: "image/png",
    });
    expect(
      checkAttachment({ name: "a.png", type: "image/png", size: ATTACHMENT_IMAGE_MAX_BYTES + 1 }),
    ).toEqual({
      ok: false,
      problem: "tooLarge",
      maxBytes: 10 * MB,
    });
    expect(checkAttachment({ name: "a.mp4", type: "video/mp4", size: 20 * MB }).ok).toBe(true);
    expect(
      checkAttachment({
        name: "a.mov",
        type: "video/quicktime",
        size: ATTACHMENT_VIDEO_MAX_BYTES + 1,
      }),
    ).toEqual({
      ok: false,
      problem: "tooLarge",
      maxBytes: 25 * MB,
    });
    expect(checkAttachment({ name: "a.gif", type: "image/gif", size: 0 })).toEqual({
      ok: false,
      problem: "empty",
    });
    expect(checkAttachment({ name: "a.txt", type: "text/plain", size: 10 })).toEqual({
      ok: false,
      problem: "type",
    });
  });

  it("lets at most five through, counting the ones already attached and skipping refused ones", () => {
    const file = (name: string, type = "image/png") => ({ name, type, size: 1000 });
    const result = triageAttachments(
      [file("a.png"), file("b.txt", "text/plain"), file("c.png"), file("d.png"), file("e.png")],
      2,
    );
    expect(result.map((entry) => (entry.check.ok ? "ok" : entry.check.problem))).toEqual([
      "ok",
      "type",
      "ok",
      "ok",
      "tooMany",
    ]);
    const none = triageAttachments([file("a.png")], ATTACHMENT_MAX_FILES);
    expect(none[0]?.check).toEqual({ ok: false, problem: "tooMany" });
  });

  it("keeps a clean name for the administration", () => {
    expect(cleanAttachmentName("C:\\Users\\jan\\Desktop\\snímek 1.png")).toBe("snímek 1.png");
    expect(cleanAttachmentName("../../etc/passwd")).toBe("passwd");
    expect(cleanAttachmentName("a\u0000b\u001f.png")).toBe("ab.png");
    expect(cleanAttachmentName("   ")).toBe("file");
    expect(cleanAttachmentName("x".repeat(300))).toHaveLength(200);
  });

  it("asks for an upload link with the name, type and size only", () => {
    expect(
      uploadRequestSchema.safeParse({ name: "a.png", type: "image/png", size: 10 }).success,
    ).toBe(true);
    expect(
      uploadRequestSchema.safeParse({ name: "a.png", type: "image/png", size: 0 }).success,
    ).toBe(false);
    expect(
      uploadRequestSchema.safeParse({ name: "a.png", type: "image/png", size: 10, path: "x" })
        .success,
    ).toBe(false);
  });
});

describe("what the bytes say", () => {
  it("tells each allowed type apart", () => {
    expect(sniffAttachment(SAMPLES.png)).toBe("png");
    expect(sniffAttachment(SAMPLES.jpeg)).toBe("jpeg");
    expect(sniffAttachment(SAMPLES.gif)).toBe("gif");
    expect(sniffAttachment(SAMPLES.webp)).toBe("webp");
    expect(sniffAttachment(SAMPLES.heic)).toBe("heif");
    expect(sniffAttachment(SAMPLES.mif1)).toBe("heif");
    expect(sniffAttachment(SAMPLES.mp4)).toBe("mp4");
    expect(sniffAttachment(SAMPLES.mov)).toBe("quicktime");
    expect(sniffAttachment(SAMPLES.oldMov)).toBe("quicktime");
    expect(sniffAttachment(SAMPLES.pdf)).toBeNull();
    expect(sniffAttachment(SAMPLES.html)).toBeNull();
    expect(sniffAttachment(new Uint8Array())).toBeNull();
  });

  it("accepts a file only when its bytes are its declared type", () => {
    expect(attachmentContentMatches("image/png", SAMPLES.png)).toBe(true);
    expect(attachmentContentMatches("image/png", SAMPLES.jpeg)).toBe(false);
    expect(attachmentContentMatches("image/heic", SAMPLES.heic)).toBe(true);
    expect(attachmentContentMatches("image/heic", SAMPLES.mp4)).toBe(false);
    // A phone's MP4 and MOV are both ISO media: either name is a video.
    expect(attachmentContentMatches("video/mp4", SAMPLES.mov)).toBe(true);
    expect(attachmentContentMatches("video/quicktime", SAMPLES.mp42)).toBe(true);
    expect(attachmentContentMatches("video/mp4", SAMPLES.heic)).toBe(false);
    expect(attachmentContentMatches("image/gif", SAMPLES.html)).toBe(false);
  });
});

describe("the attachments column read back", () => {
  it("keeps the well-formed entries only", () => {
    const good = { path: "u/uploads/a.png", name: "a.png", mime: "image/png", size: 10 };
    expect(readStoredAttachments([good, { ...good, mime: "text/html" }, null, "x"])).toEqual([
      good,
    ]);
    expect(readStoredAttachments(null)).toEqual([]);
  });
});

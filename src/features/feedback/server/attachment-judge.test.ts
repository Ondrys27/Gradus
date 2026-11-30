import { describe, expect, it } from "vitest";
import { judgeUpload, sizeFromHeaders, type UploadRow } from "./attachment-judge";

const now = new Date("2026-11-27T12:00:00Z");
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const mp4 = new Uint8Array([0, 0, 0, 0x18, ...[..."ftypisom"].map((c) => c.charCodeAt(0))]);

const row = (change: Partial<UploadRow> = {}): UploadRow => ({
  id: "u1",
  path: "user-1/uploads/u1.png",
  user_id: "user-1",
  ip_hash: null,
  name: "snímek.png",
  mime: "image/png",
  size: 2000,
  report_id: null,
  created_at: "2026-11-27T11:30:00Z",
  ...change,
});

describe("judgeUpload", () => {
  it("keeps a fresh unclaimed file with the bytes of its type, at its stored size", () => {
    expect(judgeUpload(row(), { size: 1800, head: png }, now)).toEqual({
      ok: true,
      attachment: {
        path: "user-1/uploads/u1.png",
        name: "snímek.png",
        mime: "image/png",
        size: 1800,
      },
    });
  });

  it("removes a file that lies about its type or breaks its size limit", () => {
    expect(judgeUpload(row(), { size: 1800, head: mp4 }, now)).toEqual({
      ok: false,
      reason: "content",
      remove: true,
    });
    expect(judgeUpload(row(), { size: 10 * 1024 * 1024 + 1, head: png }, now)).toMatchObject({
      reason: "tooLarge",
      remove: true,
    });
    // A video may be larger than an image.
    expect(
      judgeUpload(
        row({ mime: "video/mp4", path: "p.mp4" }),
        { size: 20 * 1024 * 1024, head: mp4 },
        now,
      ).ok,
    ).toBe(true);
  });

  it("leaves alone a file another report claimed, an old one, or one not uploaded", () => {
    expect(judgeUpload(row({ report_id: "r0" }), { size: 1800, head: png }, now)).toMatchObject({
      reason: "claimed",
      remove: false,
    });
    expect(
      judgeUpload(row({ created_at: "2026-11-27T09:00:00Z" }), { size: 1800, head: png }, now),
    ).toMatchObject({ reason: "stale", remove: false });
    expect(judgeUpload(row(), { size: null, head: null }, now)).toMatchObject({
      reason: "missing",
      remove: false,
    });
  });
});

describe("sizeFromHeaders", () => {
  it("reads the total of a partial answer, or the length of a whole one", () => {
    expect(sizeFromHeaders(new Headers({ "content-range": "bytes 0-63/48213" }), 206)).toBe(48213);
    expect(sizeFromHeaders(new Headers({ "content-range": "bytes 0-63/*" }), 206)).toBeNull();
    expect(sizeFromHeaders(new Headers({ "content-length": "512" }), 200)).toBe(512);
    expect(sizeFromHeaders(new Headers(), 200)).toBeNull();
  });
});

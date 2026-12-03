import { describe, expect, it } from "vitest";
import { restoreTarget, SCROLL_MEMORY_MS, scrollKeyOf } from "./scroll-memory-logic";

describe("scroll memory", () => {
  it("keys a page by its path, without a trailing slash", () => {
    expect(scrollKeyOf("/app/pipeline/")).toBe("/app/pipeline");
    expect(scrollKeyOf("/app")).toBe("/app");
    expect(scrollKeyOf("/")).toBe("/");
  });

  it("returns to where a recent visit was left", () => {
    expect(restoreTarget({ y: 640.4, at: 1_000 }, 1_000 + 60_000)).toBe(640);
  });

  it("starts at the top after a long time away, at the top or never visited", () => {
    expect(restoreTarget({ y: 640, at: 0 }, SCROLL_MEMORY_MS + 1)).toBeNull();
    expect(restoreTarget({ y: 0, at: 0 }, 10)).toBeNull();
    expect(restoreTarget(undefined, 10)).toBeNull();
  });
});

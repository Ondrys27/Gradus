import { describe, expect, it } from "vitest";
import { AVATAR_TONES, avatarToneFor } from "./avatar";
import { splitFaces } from "./avatar-group";

describe("splitFaces", () => {
  it("shows everyone who fits", () => {
    expect(splitFaces([1], 3)).toEqual({ faces: [1], more: 0 });
    expect(splitFaces([1, 2, 3], 3)).toEqual({ faces: [1, 2, 3], more: 0 });
  });

  it("keeps the last slot for +N, so a group never grows past its slots", () => {
    expect(splitFaces([1, 2, 3, 4], 3)).toEqual({ faces: [1, 2], more: 2 });
    expect(splitFaces([1, 2, 3, 4, 5], 3)).toEqual({ faces: [1, 2], more: 3 });
    expect(splitFaces([1, 2, 3, 4, 5], 4)).toEqual({ faces: [1, 2, 3], more: 2 });
    expect(splitFaces(Array.from({ length: 12 }, (_, i) => i), 4)).toEqual({ faces: [0, 1, 2], more: 9 });
  });

  it("always shows at least one face", () => {
    expect(splitFaces([1, 2, 3], 1)).toEqual({ faces: [1], more: 2 });
  });
});

describe("avatarToneFor", () => {
  it("gives one person the same colour every time, and nothing violet", () => {
    const id = "6f1d2c3a-0000-4000-8000-000000000001";
    expect(avatarToneFor(id)).toBe(avatarToneFor(id));
    expect(AVATAR_TONES).toContain(avatarToneFor(id));
    expect(avatarToneFor(null)).toBe("violet");
    expect(avatarToneFor("")).toBe("violet");
  });

  it("spreads people over the palette", () => {
    const tones = new Set(Array.from({ length: 60 }, (_, i) => avatarToneFor(`user-${i}-${i * 7919}`)));
    expect(tones.size).toBe(AVATAR_TONES.length);
  });
});

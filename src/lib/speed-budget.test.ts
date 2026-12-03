import { describe, expect, it } from "vitest";
import { SPEED_BUDGET, speedLimit } from "./speed-budget";

describe("speed budget", () => {
  it("is the one written in CLAUDE.md", () => {
    expect(SPEED_BUDGET).toEqual({ navFirstChangeMs: 100, navContentMs: 400, appStartMs: 1500 });
  });

  it("gives the test a margin, much more on the dev server", () => {
    expect(speedLimit(400, "build")).toBe(800);
    expect(speedLimit(400, "dev")).toBe(4000);
    expect(speedLimit(1500, "dev")).toBe(15000);
  });
});

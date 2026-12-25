import { describe, expect, it } from "vitest";
import { onboardingSteps } from "./types";

describe("onboardingSteps", () => {
  it("offers the username right after the welcome, then Claude, then asks for the mode", () => {
    for (const mode of [null, "game", "tool"] as const) {
      expect(onboardingSteps(mode).slice(0, 4)).toEqual(["welcome", "username", "claude", "mode"]);
    }
  });

  it("picks a path in game mode instead of a hand-made milestone", () => {
    expect(onboardingSteps("game")).toEqual([
      "welcome",
      "username",
      "claude",
      "mode",
      "industry",
      "path",
      "region",
      "contact",
    ]);
    expect(onboardingSteps(null)).toEqual(onboardingSteps("game"));
  });

  it("starts tool mode with its own first milestone and no path", () => {
    expect(onboardingSteps("tool")).toEqual([
      "welcome",
      "username",
      "claude",
      "mode",
      "industry",
      "region",
      "milestone",
      "contact",
    ]);
  });
});

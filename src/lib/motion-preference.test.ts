import { describe, expect, it } from "vitest";
import {
  effectiveMotionLevel,
  isMotionLevel,
  serverMotionLevel,
  settingsMotionLevel,
  shouldPlayStart,
} from "./motion-level";

describe("motion preference", () => {
  it("knows the three levels", () => {
    expect(isMotionLevel("full")).toBe(true);
    expect(isMotionLevel("reduced")).toBe(true);
    expect(isMotionLevel("off")).toBe(true);
    expect(isMotionLevel("some")).toBe(false);
    expect(isMotionLevel(null)).toBe(false);
  });

  it("reads the settings, with the old switch as reduced", () => {
    expect(settingsMotionLevel({ motion_level: "full", animations_enabled: true })).toBe("full");
    expect(settingsMotionLevel({ motion_level: "full", animations_enabled: false })).toBe("reduced");
    expect(settingsMotionLevel({ motion_level: "off", animations_enabled: false })).toBe("off");
    expect(settingsMotionLevel({ motion_level: "reduced", animations_enabled: true })).toBe("reduced");
    expect(settingsMotionLevel({})).toBe("full");
    expect(settingsMotionLevel({ motion_level: "weird", animations_enabled: true })).toBe("full");
  });

  it("lets the OS lower full to reduced and the showcase raise everything to full", () => {
    expect(effectiveMotionLevel("full", { osReduced: true, showcase: false })).toBe("reduced");
    expect(effectiveMotionLevel("full", { osReduced: false, showcase: false })).toBe("full");
    expect(effectiveMotionLevel("off", { osReduced: true, showcase: false })).toBe("off");
    expect(effectiveMotionLevel("reduced", { osReduced: false, showcase: false })).toBe("reduced");
    expect(effectiveMotionLevel("off", { osReduced: true, showcase: true })).toBe("full");
  });

  it("paints the first HTML from the cookie, else from the settings", () => {
    expect(serverMotionLevel("off", { animations_enabled: true })).toBe("off");
    expect(serverMotionLevel(undefined, { animations_enabled: false })).toBe("reduced");
    expect(serverMotionLevel("nonsense", { animations_enabled: true })).toBe("full");
    expect(serverMotionLevel(undefined, null)).toBe("full");
  });

  it("plays the start on a cold start in full only", () => {
    expect(shouldPlayStart({ started: false, level: "full" })).toBe(true);
    expect(shouldPlayStart({ started: true, level: "full" })).toBe(false);
    expect(shouldPlayStart({ started: false, level: "reduced" })).toBe(false);
    expect(shouldPlayStart({ started: false, level: "off" })).toBe(false);
  });
});

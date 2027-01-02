import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MOBILE_SCREENSHOT_NAMES, SCREENSHOT_NAMES, screenshotSrc } from "./screenshots";

describe("website screenshots", () => {
  it.each([...SCREENSHOT_NAMES, ...MOBILE_SCREENSHOT_NAMES])("%s has its file in /public", (name) => {
    expect(existsSync(path.join(process.cwd(), "public", screenshotSrc(name)))).toBe(true);
  });

  // On Vercel the daily refresh runs where /public is not on the disk.
  it("the page never looks for the files on the disk", () => {
    for (const file of ["screenshots.ts", "screenshot.tsx"]) {
      expect(readFileSync(path.join(__dirname, file), "utf8")).not.toMatch(/node:fs|existsSync/);
    }
  });
});

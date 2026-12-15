import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Phase 36: assigning contacts, owners and importing are plain code over the
 * database. None of these files may reach a model: no AI SDK, no /api/grady.
 */
const FILES = [
  ...readdirSync(__dirname)
    .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"))
    .map((file) => path.join(__dirname, file)),
];

describe("contacts of people (36.1) never call a model", () => {
  it.each(FILES.map((file) => [path.basename(file), file]))("%s", (_name, file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(/@anthropic-ai\/sdk|from ["']ai["']|\/api\/grady|createAnthropic|streamModel/);
  });

  it("covers the files of the feature", () => {
    expect(FILES.length).toBeGreaterThanOrEqual(8);
  });
});

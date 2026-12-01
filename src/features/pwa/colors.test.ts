import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PWA_COLOR_SOURCES, PWA_COLORS } from "./colors";

const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
const gradus = css.slice(
  css.indexOf('[data-theme="gradus"]'),
  css.indexOf("}", css.indexOf('[data-theme="gradus"]')),
);
const script = readFileSync(path.resolve(__dirname, "../../../scripts/brand-assets.mjs"), "utf8");

describe("colours of the installed app", () => {
  it.each(Object.entries(PWA_COLOR_SOURCES))("%s equals %s of the default theme", (key, variable) => {
    const match = gradus.match(new RegExp(`${variable}:\\s*(#[0-9a-fA-F]{6})`));
    expect(match?.[1]?.toLowerCase()).toBe(PWA_COLORS[key as keyof typeof PWA_COLORS]);
  });

  it("draws the start screens on the same canvas", () => {
    expect(script).toContain(`const CANVAS = "${PWA_COLORS.canvas}"`);
  });
});

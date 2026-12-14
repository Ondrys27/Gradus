import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_START_MS,
  EASE,
  EASE_CSS,
  MOTION_MS,
  MOTION_S,
  STAGGER,
  staggerDelayMs,
  TRANSITION,
  wordStepMs,
} from "./motion";

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

describe("motion tokens", () => {
  it("keeps every duration within the rules", () => {
    expect(MOTION_MS.fast).toBe(120);
    expect(MOTION_MS.base).toBe(220);
    expect(MOTION_MS.pageEnter).toBeLessThanOrEqual(500);
    for (const [name, value] of Object.entries(MOTION_MS)) {
      if (name === "appStart") continue;
      expect(value, name).toBeLessThanOrEqual(MOTION_MS.max);
    }
    expect(MOTION_MS.appStart).toBeLessThanOrEqual(1100);
    expect(MOTION_S.base).toBeCloseTo(0.22);
    for (const transition of Object.values(TRANSITION)) {
      expect(transition.duration).toBeLessThanOrEqual(MOTION_S.max);
    }
  });

  it("staggers at most eight elements, 30–50 ms apart", () => {
    expect(STAGGER.stepMs).toBeGreaterThanOrEqual(30);
    expect(STAGGER.stepMs).toBeLessThanOrEqual(50);
    expect(STAGGER.max).toBe(8);
    expect(staggerDelayMs(0)).toBe(0);
    expect(staggerDelayMs(3)).toBe(3 * STAGGER.stepMs);
    expect(staggerDelayMs(7)).toBe(7 * STAGGER.stepMs);
    expect(staggerDelayMs(20)).toBe(7 * STAGGER.stepMs);
    expect(staggerDelayMs(-1)).toBe(0);
    // Everything of a page is in place within pageEnter.
    expect(staggerDelayMs(100) + MOTION_MS.base).toBeLessThanOrEqual(MOTION_MS.pageEnter);
  });

  it("writes a title word by word within 300 ms", () => {
    expect(wordStepMs(1)).toBe(0);
    expect(wordStepMs(3)).toBe(STAGGER.stepMs);
    expect(wordStepMs(12) * 11).toBeLessThanOrEqual(STAGGER.titleMs);
  });

  it("fits the start of the app into its budget without waiting on purpose", () => {
    const bars = APP_START_MS.stepRise + 2 * APP_START_MS.stepDelay;
    expect(bars + APP_START_MS.fly + APP_START_MS.reveal + APP_START_MS.maxHold).toBe(MOTION_MS.appStart);
    expect(APP_START_MS.maxHold).toBeGreaterThanOrEqual(0);
    expect(APP_START_MS.replayAfter).toBe(30 * 60_000);
  });

  it("is what the stylesheet uses", () => {
    expect(css).toContain(`--motion-fast: ${MOTION_MS.fast}ms;`);
    expect(css).toContain(`--motion-base: ${MOTION_MS.base}ms;`);
    expect(css).toContain(`--motion-slow: ${MOTION_MS.slow}ms;`);
    expect(css).toContain(`--motion-count: ${MOTION_MS.count}ms;`);
    expect(css).toContain(`--motion-step: ${STAGGER.stepMs}ms;`);
    expect(css).toContain(`--motion-rise: ${STAGGER.risePx}px;`);
    expect(css).toContain(`--ease-enter: ${EASE_CSS.enter};`);
    expect(css).toContain(`--ease-exit: ${EASE_CSS.exit};`);
    expect(css).toContain(`--ease-standard: ${EASE_CSS.standard};`);
    // The CSS curves are the Framer ones.
    expect(EASE_CSS.enter).toBe(`cubic-bezier(${EASE.enter.join(", ")})`);
    expect(EASE_CSS.exit).toBe(`cubic-bezier(${EASE.exit.join(", ")})`);
    expect(EASE_CSS.standard).toBe(`cubic-bezier(${EASE.standard.join(", ")})`);
    // The stagger in CSS stops where the tokens say.
    expect(css).toContain(`:nth-child(${STAGGER.max})`);
    expect(css).not.toContain(`:nth-child(${STAGGER.max + 1})`);
  });
});

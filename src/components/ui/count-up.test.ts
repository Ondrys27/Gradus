import { describe, expect, it } from "vitest";
import { countStep, snapToStep } from "./animated-number";

describe("CountUp steps", () => {
  it("counts whole numbers by one", () => {
    expect(countStep(42)).toBe(1);
    expect(countStep(42, { decimals: 0 })).toBe(1);
    expect(snapToStep(41.4, 1)).toBe(41);
    expect(snapToStep(41.6, 1)).toBe(42);
  });

  it("counts an amount by its smallest unit, never more digits than it has", () => {
    expect(countStep(1234.5, { decimals: 2 })).toBeCloseTo(0.01);
    expect(countStep(10.4)).toBeCloseTo(0.01);
    expect(snapToStep(10.3749, 0.01)).toBeCloseTo(10.37);
    expect(snapToStep(10.375, 0.1)).toBeCloseTo(10.4);
  });
});

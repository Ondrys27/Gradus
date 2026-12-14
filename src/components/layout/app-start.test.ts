import { describe, expect, it } from "vitest";
import { APP_START_MS } from "@/lib/motion";
import { flightTo, fullRadius, holePath, markBox, startBeats, typicalFps } from "./app-start";

describe("the start of the app", () => {
  it("finds the three steps inside a lockup", () => {
    // A 30 px tall lockup: the mark is 30 × 660/456 wide, at the left.
    const box = markBox({ left: 16, top: 24, height: 30 });
    expect(box.height).toBe(30);
    expect(box.cy).toBe(39);
    expect(box.cx).toBeCloseTo(16 + (30 * (660 / 456)) / 2, 3);
  });

  it("flies the plate's mark onto the target and shrinks it to size", () => {
    const transform = flightTo({ cx: 40, cy: 36, height: 30 }, { width: 1440, height: 900 }, 72);
    expect(transform).toBe("translate(-680.00px, -414.00px) scale(0.4167)");
  });

  it("opens the circle until the farthest corner is uncovered", () => {
    expect(fullRadius(0, 0, { width: 300, height: 400 })).toBe(500);
    expect(fullRadius(150, 200, { width: 300, height: 400 })).toBe(250);
  });

  it("cuts a round hole into the plate", () => {
    const path = holePath(40, 36, 10, { width: 1440, height: 900 });
    expect(path.startsWith('path(evenodd, "M0 0H1440V900H0Z M30.00 36.00a10.00 10.00 0 1 0 20.00 0')).toBe(true);
    expect(holePath(40, 36, -5, { width: 10, height: 10 })).toContain("a0.00 0.00");
  });

  it("judges the frames of the circle by their typical gap, not by a few stalls", () => {
    // Steady 60 fps with two long stalls (a screenshot): still a fine device.
    const steady = [0, 16, 32, 48, 64, 280, 296, 312, 328, 560, 576, 592];
    expect(typicalFps(steady)).toBeCloseTo(62.5, 1);
    // Every frame late: a weak device.
    const weak = [0, 40, 80, 120, 160, 200, 240];
    expect(typicalFps(weak)).toBe(25);
    expect(typicalFps([0, 16])).toBe(60);
  });

  it("shortens the flight and the circle when the page came late, never below half", () => {
    expect(startBeats(5_000)).toEqual({ fly: APP_START_MS.fly, reveal: APP_START_MS.reveal });
    const total = APP_START_MS.fly + APP_START_MS.reveal;
    const late = startBeats(total * 0.8);
    expect(late.fly + late.reveal).toBeLessThanOrEqual(Math.ceil(total * 0.8) + 1);
    expect(startBeats(0)).toEqual({ fly: APP_START_MS.fly / 2, reveal: APP_START_MS.reveal / 2 });
  });
});

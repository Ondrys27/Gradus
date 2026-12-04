import { describe, expect, it } from "vitest";
import { originWithin } from "./use-grow-origin";

describe("a dialog growing from the press", () => {
  it("puts the origin where the press was, relative to the dialog", () => {
    expect(originWithin({ x: 300, y: 200 }, { left: 100, top: 150, width: 400, height: 300 })).toBe("200px 50px");
  });

  it("clamps a press outside the dialog to its nearest edge", () => {
    expect(originWithin({ x: 20, y: 900 }, { left: 100, top: 150, width: 400, height: 300 })).toBe("0px 300px");
    expect(originWithin({ x: 2000, y: 0 }, { left: 100, top: 150, width: 400, height: 300 })).toBe("400px 0px");
  });
});

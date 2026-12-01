import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { periodBounds } = await import("./changes-data");

describe("the period of the changes", () => {
  it("runs from the first day's midnight to after the last, in the metrics' zone (Prague)", () => {
    expect(periodBounds({ range: { from: "2026-12-01", to: "2026-12-07" } })).toEqual({
      start: "2026-11-30T23:00:00.000Z",
      end: "2026-12-07T23:00:00.000Z",
    });
    // Summer time: two hours.
    expect(periodBounds({ range: { from: "2026-07-01", to: "2026-07-01" } })).toEqual({
      start: "2026-06-30T22:00:00.000Z",
      end: "2026-07-01T22:00:00.000Z",
    });
  });
});

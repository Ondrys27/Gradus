import { describe, expect, it } from "vitest";
import { newlyGranted, parseNavKeys } from "./nav-known-logic";

describe("the dot beside a section a worker just received (32.2)", () => {
  it("reads only section keys out of what the browser stored", () => {
    expect(parseNavKeys(null)).toEqual([]);
    expect(parseNavKeys("nonsense")).toEqual([]);
    expect(parseNavKeys('{"a":1}')).toEqual([]);
    expect(parseNavKeys('["dashboard","nope",3,"finance"]')).toEqual(["dashboard", "finance"]);
  });

  it("points at what is in the menu now and was not before; nothing on the first paint", () => {
    expect(newlyGranted(null, ["dashboard", "tasks"])).toEqual([]);
    expect(newlyGranted(["dashboard", "tasks"], ["dashboard", "tasks"])).toEqual([]);
    expect(newlyGranted(["dashboard", "tasks"], ["dashboard", "tasks", "finance"])).toEqual(["finance"]);
    // A section taken away is simply gone, not "new".
    expect(newlyGranted(["dashboard", "tasks", "finance"], ["dashboard", "tasks"])).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  EMPTY_SELECTION,
  headerState,
  isSelected,
  offerAllByFilter,
  selectAllByFilter,
  selectionCount,
  toggleRow,
  toggleShown,
} from "./selection";

const shown = ["a", "b", "c", "d", "e"];

describe("picking contact rows", () => {
  it("ticks one row and remembers it as the start of a Shift range", () => {
    const one = toggleRow(EMPTY_SELECTION, shown, "b", false);
    expect([...one.ids]).toEqual(["b"]);
    expect(one.anchor).toBe("b");
    expect([...toggleRow(one, shown, "b", false).ids]).toEqual([]);
  });

  it("ticks everything between the last click and a Shift click, both ways", () => {
    const start = toggleRow(EMPTY_SELECTION, shown, "b", false);
    expect([...toggleRow(start, shown, "d", true).ids].sort()).toEqual(["b", "c", "d"]);
    const back = toggleRow(toggleRow(EMPTY_SELECTION, shown, "d", false), shown, "a", true);
    expect([...back.ids].sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("a Shift click on a ticked row unticks the range", () => {
    let selection = toggleShown(EMPTY_SELECTION, shown);
    selection = toggleRow(selection, shown, "b", false); // b off, anchor b
    selection = toggleRow(selection, shown, "d", true); // d was on → range off
    expect([...selection.ids].sort()).toEqual(["a", "e"]);
  });

  it("without an anchor on screen Shift ticks just the row", () => {
    const selection = { ...EMPTY_SELECTION, anchor: "gone" };
    expect([...toggleRow(selection, shown, "c", true).ids]).toEqual(["c"]);
  });

  it("the header box ticks the shown rows, then clears them", () => {
    const all = toggleShown(EMPTY_SELECTION, shown);
    expect(headerState(all, shown)).toBe(true);
    expect(headerState(toggleRow(all, shown, "a", false), shown)).toBe("mixed");
    expect(headerState(toggleShown(all, shown), shown)).toBe(false);
  });

  it("offers every contact of the filter once the shown ones are all ticked", () => {
    const all = toggleShown(EMPTY_SELECTION, shown);
    expect(offerAllByFilter(all, shown, 88)).toBe(true);
    expect(offerAllByFilter(all, shown, 5)).toBe(false);
    const byFilter = selectAllByFilter(all);
    expect(offerAllByFilter(byFilter, shown, 88)).toBe(false);
    expect(selectionCount(byFilter, 88)).toBe(88);
    expect(isSelected(byFilter, "not-loaded")).toBe(true);
    // A manual change ends "all by the filter".
    expect(toggleRow(byFilter, shown, "a", false).all).toBe(false);
  });
});

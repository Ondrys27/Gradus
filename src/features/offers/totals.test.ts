import { describe, expect, it } from "vitest";
import { computeOfferTotals, discountShares, itemCounts, offerLine } from "./totals";
import type { OfferItem } from "./types";

const item = (patch: Partial<OfferItem> = {}): OfferItem => ({
  id: patch.id ?? "i",
  kind: "item",
  name: "Item",
  description: null,
  quantity: 1,
  unit: "ks",
  unit_price: 100,
  vat_rate: 21,
  discount: null,
  optional: false,
  selected: false,
  source: null,
  ...patch,
});

describe("one line", () => {
  it("is quantity × price rounded to cents, minus its discount", () => {
    expect(offerLine(item({ quantity: 0.333, unit_price: 3.03 }))).toEqual({ base: 1.01, discount: 0, net: 1.01 });
    expect(offerLine(item({ quantity: 2, unit_price: 1000, discount: { type: "percent", value: 10 } }))).toEqual({
      base: 2000,
      discount: 200,
      net: 1800,
    });
    expect(offerLine(item({ quantity: 1, unit_price: 50, discount: { type: "amount", value: 80 } }))).toEqual({
      base: 50,
      discount: 50,
      net: 0,
    });
  });

  it("rounds a percent discount half away from zero", () => {
    expect(offerLine(item({ unit_price: 0.05, discount: { type: "percent", value: 50 } })).discount).toBe(0.03);
  });
});

describe("totals", () => {
  it("count optional items only when ticked", () => {
    const lines = [item({ id: "a" }), item({ id: "b", optional: true }), item({ id: "c", optional: true, selected: true })];
    expect(lines.map(itemCounts)).toEqual([true, false, true]);
    expect(computeOfferTotals(lines, "none", null, null).total).toBe(200);
  });

  it("without VAT: one sum, no VAT lines", () => {
    const totals = computeOfferTotals([item({ quantity: 2 }), item({ unit_price: 50, vat_rate: 12 })], "none", null, null);
    expect(totals).toEqual({ itemsTotal: 250, discount: 0, subtotal: 250, vatTotal: 0, total: 250, vatLines: [] });
  });

  it("with VAT: per rate from the sum of the rate, highest rate first", () => {
    const totals = computeOfferTotals(
      [item({ unit_price: 100.1 }), item({ unit_price: 100.1 }), item({ unit_price: 10, vat_rate: 12 })],
      "vat",
      null,
      null,
    );
    expect(totals.vatLines).toEqual([
      { rate: 21, base: 200.2, vat: 42.04 },
      { rate: 12, base: 10, vat: 1.2 },
    ]);
    expect(totals.total).toBe(253.44);
  });

  it("shares the offer's discount among the rates, the rest to the largest", () => {
    const lines = [item({ unit_price: 1000 }), item({ unit_price: 500, vat_rate: 12 })];
    const totals = computeOfferTotals(lines, "vat", "amount", 100);
    // 100 × 500 / 1500 = 33.33 to 12 %, the rest 66.67 to 21 %.
    expect(totals.vatLines).toEqual([
      { rate: 21, base: 933.33, vat: 196 },
      { rate: 12, base: 466.67, vat: 56 },
    ]);
    expect(totals.discount).toBe(100);
    expect(totals.subtotal).toBe(1400);
    expect(discountShares(lines, "vat", "amount", 100)).toEqual([
      { rate: 21, amount: 66.67 },
      { rate: 12, amount: 33.33 },
    ]);
  });

  it("caps an amount at the sum and a percent at 100", () => {
    expect(computeOfferTotals([item()], "none", "amount", 1000).subtotal).toBe(0);
    expect(computeOfferTotals([item()], "none", "percent", 150).subtotal).toBe(0);
    expect(computeOfferTotals([item()], "none", "percent", 12.5).discount).toBe(12.5);
  });

  it("an empty offer is zero, discounts and all", () => {
    expect(computeOfferTotals([], "vat", "percent", 10)).toEqual({
      itemsTotal: 0,
      discount: 0,
      subtotal: 0,
      vatTotal: 0,
      total: 0,
      vatLines: [],
    });
  });

  it("ignores group headings", () => {
    expect(
      computeOfferTotals([{ id: "g", kind: "group", name: "Stage 1" }, item()], "none", null, null).total,
    ).toBe(100);
  });
});

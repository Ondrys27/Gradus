import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { gridToXlsx } from "@/features/finance/plan/xlsx";
import {
  copyName,
  itemsToCsv,
  itemsToGrid,
  mapColumns,
  matchesItem,
  moveId,
  nextPosition,
  normalizeUnit,
  parsePasted,
  priceDecimals,
  readNumber,
  readPriceFile,
  readRows,
  visibleColumns,
} from "./logic";
import type { PriceItem } from "./types";

describe("numbers", () => {
  it("reads prices the way people write them", () => {
    expect(readNumber("1 200", ",")).toBe(1200);
    expect(readNumber("1 200,50 Kč", ",")).toBe(1200.5);
    expect(readNumber("€ 12.5", ",")).toBe(12.5);
    expect(readNumber("1,2k", ",")).toBe(1200);
    expect(readNumber("3x400", ",")).toBe(1200);
    expect(readNumber("21 %", ",")).toBe(21);
    expect(readNumber("1,234.50", ".")).toBe(1234.5);
    expect(readNumber("Kč", ",")).toBeNull();
    expect(readNumber("", ",")).toBeNull();
  });

  it("keeps the decimals a price needs, up to four", () => {
    expect(priceDecimals(12, "CZK")).toBe(2);
    expect(priceDecimals(12, "JPY")).toBe(0);
    expect(priceDecimals(0.125, "EUR")).toBe(3);
  });
});

describe("units and search", () => {
  it("names the usual units one way", () => {
    expect(normalizeUnit("m2")).toBe("m²");
    expect(normalizeUnit("Hodina")).toBe("hod");
    expect(normalizeUnit("pcs")).toBe("ks");
    expect(normalizeUnit("")).toBe("ks");
    expect(normalizeUnit("balení")).toBe("balení");
  });

  it("finds an item by code, name or description without diacritics", () => {
    const item = { name: "Výměna okna", description: "včetně montáže", code: "OK-1" };
    expect(matchesItem(item, "vymena")).toBe(true);
    expect(matchesItem(item, "montaze okna")).toBe(true);
    expect(matchesItem(item, "ok-1")).toBe(true);
    expect(matchesItem(item, "dron")).toBe(false);
    expect(matchesItem(item, " ")).toBe(true);
  });
});

describe("columns", () => {
  it("takes the first row for headers when it names the columns", () => {
    const grid = [
      ["Kód", "Název", "Jednotka", "Cena", "DPH"],
      ["A1", "Okno", "ks", "1200", "21"],
    ];
    expect(mapColumns(grid, true)).toEqual({
      hasHeader: true,
      columns: ["code", "name", "unit", "price", "vat"],
    });
  });

  it("guesses the layout from the width without headers", () => {
    expect(mapColumns([["Okno"]], false).columns).toEqual(["name"]);
    expect(mapColumns([["Okno", "100"]], false).columns).toEqual(["name", "price"]);
    expect(mapColumns([["Okno", "ks", "100"]], false).columns).toEqual(["name", "unit", "price"]);
    expect(mapColumns([["a", "b", "c", "d"]], false).columns).toEqual(visibleColumns(false).slice(0, 4));
  });
});

describe("reading rows", () => {
  it("reads cells pasted from a spreadsheet, tabs and quoted line breaks", () => {
    const text = 'Okno\tks\t1 200,50\nMontáž\thodina\t"850"\n\t\t\n"Dlouhý\nnázev"\tm2\t90';
    const { items, skipped } = readRows(parsePasted(text), { decimal: ",", vat: false });
    expect(items).toEqual([
      { name: "Okno", description: null, unit: "ks", unit_price: 1200.5, vat_rate: null, code: null },
      { name: "Montáž", description: null, unit: "hod", unit_price: 850, vat_rate: null, code: null },
      { name: "Dlouhý\nnázev", description: null, unit: "m²", unit_price: 90, vat_rate: null, code: null },
    ]);
    expect(skipped).toBe(0);
  });

  it("skips rows without a name and keeps VAT only for a payer and in range", () => {
    const grid = [
      ["Name", "Price", "VAT"],
      ["A", "10", "21"],
      ["", "5", "21"],
      ["B", "x", "150"],
    ];
    const payer = readRows(grid, { decimal: ".", vat: true });
    expect(payer.items.map((item) => [item.name, item.unit_price, item.vat_rate])).toEqual([
      ["A", 10, 21],
      ["B", 0, null],
    ]);
    expect(payer.skipped).toBe(1);
    expect(readRows(grid, { decimal: ".", vat: false }).items[0]?.vat_rate).toBeNull();
  });

  it("stops at the limit and says so", () => {
    const grid = Array.from({ length: 5 }, (_, i) => [`Item ${i}`, "1"]);
    const read = readRows(grid, { decimal: ".", vat: false, max: 3 });
    expect(read.items).toHaveLength(3);
    expect(read.truncated).toBe(true);
  });
});

describe("files", () => {
  const items: PriceItem[] = [
    { id: "1", price_list_id: "l", name: "Okno; velké", description: "se \"sítí\"", unit: "ks", unit_price: 1200.5, vat_rate: 21, code: "OK", position: 0, archived_at: null },
    { id: "2", price_list_id: "l", name: "Montáž", description: null, unit: "hod", unit_price: 850, vat_rate: 21, code: null, position: 1, archived_at: null },
  ];
  const texts = { code: "Kód", name: "Název", description: "Popis", unit: "Jednotka", price: "Cena", vat: "DPH" };

  it("writes a CSV that reads back to the same items", () => {
    const grid = itemsToGrid(items, { vat: true, currency: "CZK", texts });
    const csv = itemsToCsv(grid);
    expect(csv.startsWith("﻿Kód,Název")).toBe(true);
    const back = readPriceFile("cenik.csv", strToU8(csv), { decimal: ",", vat: true });
    expect(back.hasHeader).toBe(true);
    expect(back.items.map((item) => [item.name, item.unit_price, item.vat_rate, item.code])).toEqual([
      ["Okno; velké", 1200.5, 21, "OK"],
      ["Montáž", 850, 21, null],
    ]);
  });

  it("writes an XLSX that reads back to the same items", () => {
    const grid = itemsToGrid(items, { vat: false, currency: "CZK", texts });
    const bytes = gridToXlsx(grid, "Servis oken");
    const back = readPriceFile("cenik.xlsx", bytes, { decimal: ",", vat: false });
    expect(back.format).toBe("xlsx");
    expect(back.items.map((item) => [item.name, item.unit, item.unit_price])).toEqual([
      ["Okno; velké", "ks", 1200.5],
      ["Montáž", "hod", 850],
    ]);
  });

  it("refuses a file that is too big", () => {
    expect(() =>
      readPriceFile("x.csv", new Uint8Array(3 * 1024 * 1024), { decimal: ",", vat: false }),
    ).toThrow();
  });
});

describe("order", () => {
  it("places the next item after the last and moves ids without losing any", () => {
    expect(nextPosition([])).toBe(0);
    expect(nextPosition([{ position: 3 }, { position: 7 }])).toBe(8);
    expect(moveId(["a", "b", "c", "d"], "d", 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveId(["a", "b", "c"], "a", 99)).toEqual(["b", "c", "a"]);
  });

  it("names a copy within the limit", () => {
    expect(copyName("Okno", "(copy)")).toBe("Okno (copy)");
    expect(copyName("x".repeat(300), "(copy)")).toHaveLength(200);
  });
});

import { parseCsv, readContactsFile, UnreadableContactsFile } from "@/features/contacts/assign/import-file";
import { csvCell } from "@/features/account/data-export";
import { parseAmountInput } from "@/features/finance/plan/amount-input";
import type { Grid, GridCell } from "@/features/finance/plan/layout";
import { currencyDigits } from "@/lib/currency";
import {
  DEFAULT_UNIT,
  LIMITS,
  type ItemDraft,
  type PriceItem,
} from "./types";

/**
 * The rules of price lists without React or the database (Vitest): reading
 * rows pasted from Excel or Google Sheets and imported from a file, writing
 * them out again, the search and the small helpers the editor shares with
 * Grady's tools.
 */

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** Lower case without diacritics, for the search and for header words. */
export function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function matchesItem(item: Pick<PriceItem, "name" | "description" | "code">, term: string): boolean {
  const needle = plain(term);
  if (!needle) return true;
  const hay = plain(`${item.code ?? ""} ${item.name} ${item.description ?? ""}`);
  return needle.split(" ").every((word) => hay.includes(word));
}

const UNIT_ALIASES: Record<string, string> = {
  ks: "ks",
  kus: "ks",
  kusy: "ks",
  pcs: "ks",
  pc: "ks",
  piece: "ks",
  pieces: "ks",
  hod: "hod",
  h: "hod",
  hr: "hod",
  hrs: "hod",
  hodina: "hod",
  hodin: "hod",
  hour: "hod",
  hours: "hod",
  m2: "m²",
  "m 2": "m²",
  sqm: "m²",
  km: "km",
  den: "den",
  dnu: "den",
  dny: "den",
  day: "den",
  days: "den",
  d: "den",
};

/** "m2" → "m²", "hodina" → "hod"; anything else stays as typed (up to 20 characters). */
export function normalizeUnit(raw: string): string {
  const text = raw.trim().slice(0, LIMITS.unit);
  if (!text) return DEFAULT_UNIT;
  const alias = UNIT_ALIASES[plain(text).replace(/²/g, "2")] ?? UNIT_ALIASES[plain(text)];
  return alias ?? text;
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

/**
 * A price or a rate as people write it: "1 200", "1 200,50 Kč", "€ 12.5",
 * "21 %", "1,2k", "3*400". Currency signs, letters and % are dropped; empty
 * or unreadable gives null.
 */
export function readNumber(text: string, decimal: "," | "."): number | null {
  const cleaned = text
    .replace(/%/g, "")
    // "3x400" and "3×400" are a product; "1,2k" and "2 M" are thousands and millions
    // (marked with control characters so the letters of "Kč" are dropped, not read).
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1*")
    .replace(/(\d)\s*[kK](?![\p{L}\p{N}])/gu, "$1\u0001")
    .replace(/(\d)\s*[mM](?![\p{L}\p{N}])/gu, "$1\u0002")
    .replace(/[^\d\s.,+\-*/()'’\u00a0\u202f\u0001\u0002]/g, "")
    .replace(/\u0001/g, "k")
    .replace(/\u0002/g, "m");
  const result = parseAmountInput(cleaned, decimal);
  if (!result.ok || result.value === null) return null;
  return result.value;
}

/** Whole numbers stay whole; the stored value has up to 4 decimals. */
export function roundPrice(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function priceDecimals(value: number, currency: string): number {
  const digits = currencyDigits(currency);
  for (let places = digits; places < 4; places += 1) {
    if (Math.abs(value * 10 ** places - Math.round(value * 10 ** places)) < 1e-9) return places;
  }
  return Number.isInteger(value) ? 0 : 4;
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export const COLUMN_KEYS = ["code", "name", "description", "unit", "price", "vat"] as const;
export type ColumnKey = (typeof COLUMN_KEYS)[number];

/** The columns of the editor in order; VAT only for a VAT payer. */
export function visibleColumns(vat: boolean): ColumnKey[] {
  return COLUMN_KEYS.filter((key) => vat || key !== "vat");
}

const HEADER_WORDS: Record<ColumnKey, readonly string[]> = {
  code: ["kod", "code", "sku", "cislo", "id", "artikl"],
  name: ["nazev", "name", "polozka", "item", "produkt", "product", "sluzba", "service", "popis polozky"],
  description: ["popis", "description", "poznamka", "detail", "details"],
  unit: ["jednotka", "unit", "mj", "merna jednotka", "uom"],
  price: ["cena", "price", "cena za jednotku", "unit price", "cena bez dph", "sazba", "castka", "amount"],
  vat: ["dph", "vat", "sazba dph", "vat rate", "tax", "dan"],
};

function headerKey(cell: string): ColumnKey | null {
  const word = plain(cell);
  if (!word) return null;
  for (const key of COLUMN_KEYS) if (HEADER_WORDS[key].includes(word)) return key;
  // "Cena (Kč)", "Unit price (EUR)" and the like.
  const first = word.split(" ")[0] ?? "";
  for (const key of COLUMN_KEYS) if (HEADER_WORDS[key].includes(first)) return key;
  return null;
}

export type ColumnMapping = { hasHeader: boolean; columns: (ColumnKey | null)[] };

/**
 * Which column is what. A first row with names of columns (Czech or English)
 * decides; without it the layout is guessed from the width: one column is
 * names, two are name and price, three are name, unit and price, more follow
 * the editor's own order.
 */
export function mapColumns(grid: readonly (readonly string[])[], vat: boolean): ColumnMapping {
  const width = Math.max(0, ...grid.map((row) => row.length));
  const first = grid[0] ?? [];
  const named = first.map(headerKey);
  const used = new Set<ColumnKey>();
  const columns = named.map((key) => {
    if (!key || used.has(key)) return null;
    used.add(key);
    return key;
  });
  const hits = columns.filter(Boolean).length;
  if (used.has("name") && hits >= 2) {
    while (columns.length < width) columns.push(null);
    return { hasHeader: true, columns };
  }
  const guess: ColumnKey[] =
    width <= 1
      ? ["name"]
      : width === 2
        ? ["name", "price"]
        : width === 3
          ? ["name", "unit", "price"]
          : visibleColumns(vat);
  return {
    hasHeader: false,
    columns: Array.from({ length: width }, (_, index) => guess[index] ?? null),
  };
}

// ---------------------------------------------------------------------------
// Reading rows
// ---------------------------------------------------------------------------

export type ReadRows = { items: ItemDraft[]; skipped: number; truncated: boolean };

/**
 * Rows of cells → items. A row without a name is skipped (counted); a price
 * that can not be read is 0 so nothing typed is lost, the rate is kept only
 * when it is between 0 and 100. `vat` off drops the rates (a company that is
 * no VAT payer has none).
 */
export function readRows(
  grid: readonly (readonly string[])[],
  options: { decimal: "," | "."; vat: boolean; max?: number; mapping?: ColumnMapping },
): ReadRows {
  const mapping = options.mapping ?? mapColumns(grid, options.vat);
  const max = options.max ?? LIMITS.perBatch;
  const body = mapping.hasHeader ? grid.slice(1) : grid;
  const items: ItemDraft[] = [];
  let skipped = 0;
  let truncated = false;
  for (const row of body) {
    const cell = (key: ColumnKey) => {
      const index = mapping.columns.indexOf(key);
      return index >= 0 ? (row[index] ?? "").trim() : "";
    };
    if (row.every((value) => !value.trim())) continue;
    const name = cell("name").slice(0, LIMITS.itemName);
    if (!name) {
      skipped += 1;
      continue;
    }
    if (items.length >= max) {
      truncated = true;
      break;
    }
    const price = readNumber(cell("price"), options.decimal);
    const rate = options.vat ? readNumber(cell("vat"), options.decimal) : null;
    items.push({
      name,
      description: cell("description").slice(0, LIMITS.description) || null,
      unit: normalizeUnit(cell("unit")),
      unit_price: price === null ? 0 : clampPrice(price),
      vat_rate: rate !== null && rate >= 0 && rate <= LIMITS.vatRate ? Math.round(rate * 100) / 100 : null,
      code: cell("code").slice(0, LIMITS.code) || null,
    });
  }
  return { items, skipped, truncated };
}

function clampPrice(value: number): number {
  return Math.min(LIMITS.price, Math.max(0, roundPrice(value)));
}

/** Text from the clipboard (Excel and Sheets give tabs, quotes around cells with line breaks). */
export function parsePasted(text: string): string[][] {
  if (!text.includes("\t")) return text.includes("\n") ? splitLines(text) : [[text]];
  return parseDelimited(text, "\t");
}

function splitLines(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => [line])
    .filter((row) => row[0]!.trim() !== "");
}

export function parseDelimited(input: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((line) => line.some((value) => value.trim() !== ""));
}

export type ImportedFile = ReadRows & { format: "csv" | "xlsx"; hasHeader: boolean };

/** A CSV or XLSX file (max 2 MB, the first sheet) as items; throws UnreadableContactsFile. */
export function readPriceFile(
  name: string,
  bytes: Uint8Array,
  options: { decimal: "," | "."; vat: boolean },
): ImportedFile {
  if (bytes.byteLength > LIMITS.importBytes) throw new UnreadableContactsFile("tooBig");
  const { format, grid } = readContactsFile(name, bytes);
  // Numbers inside an XLSX are always written with a dot.
  const decimal = format === "xlsx" ? "." : options.decimal;
  const mapping = mapColumns(grid, options.vat);
  const read = readRows(grid, { decimal, vat: options.vat, max: LIMITS.perImport, mapping });
  return { ...read, format, hasHeader: mapping.hasHeader };
}

export { parseCsv, UnreadableContactsFile };

// ---------------------------------------------------------------------------
// Writing rows
// ---------------------------------------------------------------------------

export type ExportTexts = Record<ColumnKey, string>;

/** The list as a grid for the XLSX writer and CSV: a header row, then every item. */
export function itemsToGrid(
  items: readonly PriceItem[],
  options: { vat: boolean; currency: string; texts: ExportTexts },
): Grid {
  const columns = visibleColumns(options.vat);
  const header: GridCell[] = columns.map((key) => ({ v: options.texts[key], style: "header" }));
  const rows: GridCell[][] = items.map((item) =>
    columns.map((key): GridCell => {
      switch (key) {
        case "code":
          return { v: item.code, style: "text" };
        case "name":
          return { v: item.name, style: "text" };
        case "description":
          return { v: item.description, style: "text" };
        case "unit":
          return { v: item.unit, style: "text" };
        case "price":
          return { v: item.unit_price, style: "input" };
        case "vat":
          return { v: item.vat_rate, style: "input" };
      }
    }),
  );
  const widths = columns.map((key) =>
    key === "name" ? 40 : key === "description" ? 48 : key === "code" ? 14 : key === "unit" ? 10 : 14,
  );
  return {
    cells: [header, ...rows],
    widths,
    decimals: items.some((item) => !Number.isInteger(item.unit_price)),
  };
}

/** CSV with a byte order mark and CRLF, prices as plain numbers (a dot), for Excel and Sheets. */
export function itemsToCsv(grid: Grid): string {
  const lines = grid.cells.map((line) => line.map((cell) => csvCell(cell?.v ?? null)).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------------------
// Order and copies
// ---------------------------------------------------------------------------

/** The position after the last of the items (or 0 for an empty list). */
export function nextPosition(items: readonly Pick<PriceItem, "position">[]): number {
  return items.reduce((max, item) => Math.max(max, item.position + 1), 0);
}

/** `ids` moved so that `id` sits at `index`; the rest keep their order. */
export function moveId(ids: readonly string[], id: string, index: number): string[] {
  const rest = ids.filter((value) => value !== id);
  const at = Math.max(0, Math.min(rest.length, index));
  rest.splice(at, 0, id);
  return rest;
}

/** A draft from an item, e.g. for a copy or a move into another list. */
export function draftOf(item: PriceItem): ItemDraft {
  return {
    name: item.name,
    description: item.description,
    unit: item.unit,
    unit_price: item.unit_price,
    vat_rate: item.vat_rate,
    code: item.code,
  };
}

/** "Name" → "Name (copy)"; the suffix is a translation; the name stays within its limit. */
export function copyName(name: string, suffix: string): string {
  const tail = ` ${suffix}`;
  return `${name.slice(0, LIMITS.itemName - tail.length)}${tail}`;
}

import { unzipSync } from "fflate";
import { toE164 } from "@/lib/phone";
import type { ImportRow } from "./ops";

/**
 * Reading a file of contacts in the browser (36.1): CSV (comma, semicolon
 * or tab, quotes, a BOM, Windows line ends) and XLSX (the first sheet, read
 * with a small reader of its XML: no formulas run, no entities expanded,
 * only the parts needed and none bigger than a limit). Then the columns are
 * matched to the fields of a contact by their headers in Czech or English,
 * and the rows become what contacts_import() takes. Pure: Vitest.
 */

/** The biggest file the import reads. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** The most contacts one import takes (in calls of 500). */
export const MAX_IMPORT_ROWS = 5000;
const MAX_UNPACKED_PART = 40 * 1024 * 1024;
const MAX_COLUMNS = 60;

export const IMPORT_FIELDS = [
  "company_name",
  "full_name",
  "first_name",
  "last_name",
  "email",
  "phone",
  "website",
  "address",
  "city",
  "postal_code",
  "notes",
  "tags",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export class UnreadableContactsFile extends Error {
  constructor(readonly code: "tooBig" | "unreadable" | "empty") {
    super(code);
    this.name = "UnreadableContactsFile";
  }
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** The separator of the first line that splits it best (outside quotes). */
export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  let best = ",";
  let bestCount = 0;
  for (const candidate of [";", ",", "\t"]) {
    let inQuotes = false;
    let count = 0;
    for (const char of firstLine) {
      if (char === '"') inQuotes = !inQuotes;
      else if (char === candidate && !inQuotes) count += 1;
    }
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else inQuotes = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell === "") inQuotes = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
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
  return cleanGrid(rows);
}

// ---------------------------------------------------------------------------
// XLSX (the first sheet)
// ---------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function attribute(tag: string, name: string): string | null {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

function textRuns(xml: string): string {
  return decodeXml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
}

/** "BC12" → 54 (zero-based column). */
export function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/i.exec(reference)?.[0].toUpperCase() ?? "";
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function firstSheetPath(parts: Map<string, string>): string | null {
  const workbook = parts.get("xl/workbook.xml") ?? "";
  const rels = parts.get("xl/_rels/workbook.xml.rels") ?? "";
  const firstSheet = /<sheet\b[^>]*>/.exec(workbook)?.[0];
  const id = firstSheet ? attribute(firstSheet, "r:id") : null;
  if (id) {
    for (const match of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (attribute(match[0], "Id") !== id) continue;
      const target = attribute(match[0], "Target");
      if (target) return target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    }
  }
  const sheets = [...parts.keys()]
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((a, b) => Number(/\d+/.exec(a)?.[0]) - Number(/\d+/.exec(b)?.[0]));
  return sheets[0] ?? null;
}

export function readXlsx(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) =>
        file.originalSize <= MAX_UNPACKED_PART &&
        (file.name === "xl/workbook.xml" ||
          file.name === "xl/_rels/workbook.xml.rels" ||
          file.name === "xl/sharedStrings.xml" ||
          /^xl\/worksheets\/[^/]+\.xml$/.test(file.name)),
    });
  } catch {
    throw new UnreadableContactsFile("unreadable");
  }
  const decoder = new TextDecoder();
  const parts = new Map(Object.entries(files).map(([name, data]) => [name, decoder.decode(data)]));
  const path = firstSheetPath(parts);
  const xml = path ? parts.get(path) : undefined;
  if (xml === undefined) throw new UnreadableContactsFile("unreadable");
  const shared = [...(parts.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (match) => textRuns(match[1]!),
  );
  const rows: string[][] = [];
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cell of row[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1] ?? "";
      const body = cell[2] ?? "";
      const type = attribute(attrs, "t");
      const value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let text = "";
      if (type === "s") text = shared[Number(value)] ?? "";
      else if (type === "inlineStr") text = textRuns(body);
      else if (type === "b") text = value === "1" ? "TRUE" : "FALSE";
      else if (value !== undefined) text = decodeXml(value);
      const reference = attribute(attrs, "r");
      const index = reference ? columnIndex(reference) : cells.length;
      if (index < 0 || index >= MAX_COLUMNS) continue;
      while (cells.length < index) cells.push("");
      cells[index] = text;
    }
    rows.push(cells);
    if (rows.length > MAX_IMPORT_ROWS + 1) break;
  }
  return cleanGrid(rows);
}

/** Trimmed cells, no empty rows, at most the columns and rows the import takes. */
function cleanGrid(rows: string[][]): string[][] {
  return rows
    .map((row) => row.slice(0, MAX_COLUMNS).map((cell) => cell.replace(/[\r\n\t]+/g, " ").trim()))
    .filter((row) => row.some((cell) => cell !== ""))
    .slice(0, MAX_IMPORT_ROWS + 1);
}

/** Reads a file of contacts by its name and first bytes. */
export function readContactsFile(name: string, bytes: Uint8Array): { format: "csv" | "xlsx"; grid: string[][] } {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new UnreadableContactsFile("tooBig");
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const format = zip || /\.xlsx$/i.test(name) ? "xlsx" : "csv";
  const grid = format === "xlsx" ? readXlsx(bytes) : parseCsv(new TextDecoder().decode(bytes));
  if (!grid.length) throw new UnreadableContactsFile("empty");
  return { format, grid };
}

// ---------------------------------------------------------------------------
// Columns → fields
// ---------------------------------------------------------------------------

/** Lower case, no diacritics, only letters and digits with single spaces. */
export function headerKey(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const HEADERS: Record<ImportField, readonly string[]> = {
  company_name: [
    "firma", "spolecnost", "nazev", "nazev firmy", "nazev spolecnosti", "obchodni nazev",
    "organizace", "company", "company name", "business", "organization", "organisation", "account",
  ],
  full_name: [
    "jmeno a prijmeni", "cele jmeno", "kontaktni osoba", "osoba", "kontakt", "full name",
    "contact", "contact name", "contact person", "name",
  ],
  first_name: ["jmeno", "krestni jmeno", "first name", "firstname", "given name"],
  last_name: ["prijmeni", "last name", "lastname", "surname", "family name"],
  email: ["email", "e mail", "mail", "emailova adresa", "email address"],
  phone: [
    "telefon", "tel", "telefonni cislo", "cislo", "mobil", "mobilni telefon", "phone",
    "phone number", "mobile", "telephone",
  ],
  website: ["web", "webove stranky", "webova stranka", "www", "website", "url", "site"],
  address: ["adresa", "ulice", "sidlo", "address", "street", "street address"],
  city: ["mesto", "obec", "city", "town"],
  postal_code: ["psc", "zip", "zip code", "postal code", "postcode"],
  notes: ["poznamka", "poznamky", "popis", "note", "notes", "description", "comment"],
  tags: ["stitek", "stitky", "tag", "tags", "label", "labels"],
};

const BY_HEADER = new Map<string, ImportField>(
  (Object.entries(HEADERS) as [ImportField, readonly string[]][]).flatMap(([field, names]) =>
    names.map((name) => [name, field] as const),
  ),
);

/** The field a header names, or null. */
export function guessField(header: string): ImportField | null {
  return BY_HEADER.get(headerKey(header)) ?? null;
}

/**
 * The first row is a header when one of its cells names a field. The
 * mapping takes each field once (the first column naming it).
 */
export function guessMapping(grid: string[][]): { hasHeader: boolean; mapping: (ImportField | null)[] } {
  const first = grid[0] ?? [];
  const width = Math.max(0, ...grid.slice(0, 50).map((row) => row.length));
  const used = new Set<ImportField>();
  const mapping = Array.from({ length: width }, (_, index) => {
    const field = guessField(first[index] ?? "");
    if (!field || used.has(field)) return null;
    used.add(field);
    return field;
  });
  const hasHeader = mapping.some((field) => field !== null);
  return { hasHeader, mapping };
}

const URL_LIKE = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ImportPlan = {
  rows: ImportRow[];
  /** Rows with a phone that is not a phone number (imported without it). */
  badPhones: number;
  /** Rows with an e-mail that is not one (imported without it). */
  badEmails: number;
  /** Rows beyond MAX_IMPORT_ROWS, left out. */
  cut: number;
};

/** "Jan Novák" → { first: "Jan", last: "Novák" }. */
function splitName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/);
  if (parts.length < 2) return { first: parts[0] ?? "", last: "" };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1]! };
}

/** The grid as contacts, the phone read in the user's country into E.164. */
export function planImport(
  grid: string[][],
  mapping: readonly (ImportField | null)[],
  hasHeader: boolean,
  country: string | null,
): ImportPlan {
  const body = hasHeader ? grid.slice(1) : grid;
  const cut = Math.max(0, body.length - MAX_IMPORT_ROWS);
  let badPhones = 0;
  let badEmails = 0;
  const rows = body.slice(0, MAX_IMPORT_ROWS).map((cells) => {
    const value = (field: ImportField) => {
      const index = mapping.indexOf(field);
      return index >= 0 ? (cells[index] ?? "").trim() : "";
    };
    const row: ImportRow = {};
    const set = (key: keyof ImportRow, text: string, max: number) => {
      if (text && key !== "tags") (row as Record<string, string>)[key] = text.slice(0, max);
    };
    set("company_name", value("company_name"), 120);
    let first = value("first_name");
    let last = value("last_name");
    const full = value("full_name");
    if (full && !first && !last) ({ first, last } = splitName(full));
    set("first_name", first, 120);
    set("last_name", last, 120);
    const email = value("email").toLowerCase();
    if (email) {
      if (EMAIL_LIKE.test(email)) row.email = email.slice(0, 254);
      else badEmails += 1;
    }
    const phoneText = value("phone");
    if (phoneText) {
      const phone = toE164(phoneText, country);
      if (phone) row.phone = phone;
      else badPhones += 1;
    }
    const website = value("website");
    if (website && URL_LIKE.test(website)) row.website = website.slice(0, 300);
    set("address", value("address"), 300);
    set("city", value("city"), 120);
    set("postal_code", value("postal_code"), 20);
    set("notes", value("notes"), 5000);
    const tags = value("tags")
      .split(/[,;|]/)
      .map((tag) => tag.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 20);
    if (tags.length) row.tags = tags;
    return row;
  });
  return { rows, badPhones, badEmails, cut };
}

/** A row with no name the import would refuse ("noName"). */
export function hasName(row: ImportRow): boolean {
  return Boolean(row.company_name || row.first_name || row.last_name);
}

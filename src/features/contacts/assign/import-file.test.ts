import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  detectDelimiter,
  guessField,
  guessMapping,
  hasName,
  parseCsv,
  planImport,
  readContactsFile,
  readXlsx,
  UnreadableContactsFile,
} from "./import-file";

describe("reading a CSV of contacts", () => {
  it("finds the separator and keeps quoted text whole", () => {
    expect(detectDelimiter("Firma;Telefon;Město\n")).toBe(";");
    expect(detectDelimiter('Company,"Phone, mobile"\tx\n')).toBe(",");
    const grid = parseCsv(
      '﻿Firma;Telefon;Poznámka\r\n"Novák; s.r.o.";777 123 456;"řekl ""ano"""\r\n\r\nBeta;;\n',
    );
    expect(grid).toEqual([
      ["Firma", "Telefon", "Poznámka"],
      ["Novák; s.r.o.", "777 123 456", 'řekl "ano"'],
      ["Beta", "", ""],
    ]);
  });
});

function xlsx(rows: string[][]): Uint8Array {
  const strings: string[] = [];
  const index = (text: string) => {
    const at = strings.indexOf(text);
    if (at >= 0) return at;
    strings.push(text);
    return strings.length - 1;
  };
  const columns = "ABCDEFGH";
  const sheetRows = rows
    .map(
      (row, r) =>
        `<row r="${r + 1}">${row
          .map((cell, c) =>
            /^\d+$/.test(cell)
              ? `<c r="${columns[c]}${r + 1}"><v>${cell}</v></c>`
              : `<c r="${columns[c]}${r + 1}" t="s"><v>${index(cell)}</v></c>`,
          )
          .join("")}</row>`,
    )
    .join("");
  return zipSync({
    "xl/workbook.xml": strToU8(
      '<workbook xmlns:r="r"><sheets><sheet name="Kontakty" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    "xl/sharedStrings.xml": strToU8(
      `<sst>${strings.map((text) => `<si><t>${text.replace(/&/g, "&amp;")}</t></si>`).join("")}</sst>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`),
  });
}

describe("reading an XLSX of contacts", () => {
  it("reads the first sheet with shared strings and numbers", () => {
    const bytes = xlsx([
      ["Název firmy", "Telefon", "E-mail"],
      ["Okna & dveře", "420777123456", "info@okna.cz"],
    ]);
    expect(readXlsx(bytes)).toEqual([
      ["Název firmy", "Telefon", "E-mail"],
      ["Okna & dveře", "420777123456", "info@okna.cz"],
    ]);
    expect(readContactsFile("kontakty.xlsx", bytes).format).toBe("xlsx");
  });

  it("refuses what is not a workbook, and files too big", () => {
    expect(() => readXlsx(strToU8("PK not a zip"))).toThrow(UnreadableContactsFile);
    expect(() => readContactsFile("big.csv", new Uint8Array(5 * 1024 * 1024 + 1))).toThrow(
      UnreadableContactsFile,
    );
    expect(() => readContactsFile("empty.csv", strToU8("\n\n"))).toThrow(UnreadableContactsFile);
  });
});

describe("columns to fields", () => {
  it("knows the headers in Czech and English, without diacritics", () => {
    expect(guessField("Název firmy")).toBe("company_name");
    expect(guessField("PŘÍJMENÍ")).toBe("last_name");
    expect(guessField("E-mail")).toBe("email");
    expect(guessField("Mobile")).toBe("phone");
    expect(guessField("PSČ")).toBe("postal_code");
    expect(guessField("Kontaktní osoba")).toBe("full_name");
    expect(guessField("Barva")).toBeNull();
  });

  it("takes each field once and notices a missing header", () => {
    expect(guessMapping([["Firma", "Telefon", "Tel"], ["A", "1", "2"]])).toEqual({
      hasHeader: true,
      mapping: ["company_name", "phone", null],
    });
    expect(guessMapping([["Novák s.r.o.", "777123456"]]).hasHeader).toBe(false);
  });

  it("makes contacts: phones in E.164, names split, bad values left out", () => {
    const grid = [
      ["Firma", "Kontaktní osoba", "Telefon", "E-mail", "Web", "Štítky"],
      ["Okna Novák", "Jan Novák", "777 123 456", "JAN@okna.cz", "okna.cz", "vip, Brno"],
      ["", "", "12", "neni-email", "", ""],
    ];
    const plan = planImport(grid, guessMapping(grid).mapping, true, "CZ");
    expect(plan.rows[0]).toEqual({
      company_name: "Okna Novák",
      first_name: "Jan",
      last_name: "Novák",
      email: "jan@okna.cz",
      phone: "+420777123456",
      website: "okna.cz",
      tags: ["vip", "Brno"],
    });
    expect(plan.badPhones).toBe(1);
    expect(plan.badEmails).toBe(1);
    expect(plan.rows.filter(hasName)).toHaveLength(1);
  });

  it("leaves out rows beyond the limit", () => {
    const grid = Array.from({ length: 5003 }, (_, i) => [`Firma ${i}`]);
    const plan = planImport(grid, ["company_name"], false, "CZ");
    expect(plan.rows).toHaveLength(5000);
    expect(plan.cut).toBe(3);
  });
});

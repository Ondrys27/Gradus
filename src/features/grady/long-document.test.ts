import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { docxPageCount, longDocumentNotice, pdfPageCount } from "./long-document";

const pdf = (pages: number, treeCount?: number) =>
  strToU8(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count ${treeCount ?? pages} >> endobj\n` +
      Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj << /Type /Page /Parent 2 0 R >> endobj\n`).join(""),
  );

describe("a long document before it is sent (31.1)", () => {
  it("counts a PDF's pages from its page objects or its page tree", () => {
    expect(pdfPageCount(pdf(3))).toBe(3);
    // Object streams hide the pages; the tree's /Count still tells.
    expect(pdfPageCount(pdf(0, 45))).toBe(45);
    expect(pdfPageCount(strToU8("not a pdf"))).toBeNull();
  });

  it("reads Word's page count from docProps/app.xml", () => {
    const docx = zipSync({
      "docProps/app.xml": strToU8("<Properties><Pages>34</Pages></Properties>"),
      "word/document.xml": strToU8("<w:document/>"),
    });
    expect(docxPageCount(docx)).toBe(34);
    expect(docxPageCount(strToU8("broken"))).toBeNull();
  });

  it("gives a notice only over the limits", () => {
    const limits = { maxPages: 20, maxChars: 15_000 };
    expect(longDocumentNotice("pdf", pdf(21), limits)).toEqual({ kind: "pages", pages: 20 });
    expect(longDocumentNotice("pdf", pdf(20), limits)).toBeNull();
    expect(longDocumentNotice("txt", new Uint8Array(15_001), limits)).toEqual({ kind: "chars", chars: 15_000 });
    expect(longDocumentNotice("png", new Uint8Array(10_000_000), limits)).toBeNull();
  });
});

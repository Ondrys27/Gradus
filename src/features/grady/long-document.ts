/**
 * "Long document, I will read the first 20 pages" before a file is sent
 * (step 31.1). Pure and cheap, in the browser: a PDF's pages counted from its
 * page objects or its page tree (/Count), a Word file's from docProps/app.xml,
 * a text file by its size. Unknown = no notice; the server cuts the file to
 * the same limits anyway and tells Grady it did.
 */
import { unzipSync } from "fflate";
import type { FileKind } from "./files";

/** Pages of a PDF from its bytes, or null when they can not be told without parsing. */
export function pdfPageCount(bytes: Uint8Array): number | null {
  // Latin-1 keeps every byte one character, so the markers are found wherever they are.
  const text = new TextDecoder("latin1").decode(bytes);
  const pages = text.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
  let tree = 0;
  for (const match of text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g)) {
    tree = Math.max(tree, Number(match[1] ?? match[2] ?? 0));
  }
  const count = Math.max(pages, tree);
  return count > 0 ? count : null;
}

/** Pages Word stored in docProps/app.xml, or null. */
export function docxPageCount(bytes: Uint8Array): number | null {
  try {
    const files = unzipSync(bytes, {
      filter: (file) => file.name === "docProps/app.xml" && file.originalSize <= 1024 * 1024,
    });
    const xml = files["docProps/app.xml"];
    if (!xml) return null;
    const pages = /<Pages>(\d+)<\/Pages>/.exec(new TextDecoder().decode(xml))?.[1];
    return pages ? Number(pages) : null;
  } catch {
    return null;
  }
}

export type LongDocumentNotice = { kind: "pages"; pages: number } | { kind: "chars"; chars: number };

/**
 * The notice for one file, or null when it fits: a PDF or a Word file over
 * the page limit, a text or CSV file over the character limit (a byte is at
 * least one character, so the size is enough).
 */
export function longDocumentNotice(
  kind: FileKind,
  bytes: Uint8Array,
  limits: { maxPages: number; maxChars: number },
): LongDocumentNotice | null {
  if (kind === "pdf" || kind === "docx") {
    const pages = kind === "pdf" ? pdfPageCount(bytes) : docxPageCount(bytes);
    if (pages !== null && pages > limits.maxPages) return { kind: "pages", pages: limits.maxPages };
    return null;
  }
  if ((kind === "txt" || kind === "csv") && bytes.length > limits.maxChars) {
    return { kind: "chars", chars: limits.maxChars };
  }
  return null;
}

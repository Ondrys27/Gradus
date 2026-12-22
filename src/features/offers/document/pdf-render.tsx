import { Document, renderToBuffer } from "@react-pdf/renderer";
import { PDF_PRIMITIVES, registerFonts } from "@/features/invoices/document/pdf-render";
import type { OfferDocument } from "./model";
import { OfferTemplate } from "./template";

/**
 * The offer as a PDF, drawn on the server by the same renderer, fonts and
 * primitives as the invoices (no browser, no AI).
 */
export async function renderOfferPdf(doc: OfferDocument): Promise<Uint8Array> {
  registerFonts();
  const buffer = await renderToBuffer(
    <Document title={doc.fileTitle} author={doc.author} creator={doc.author} producer={doc.author}>
      <OfferTemplate doc={doc} P={PDF_PRIMITIVES} />
    </Document>,
  );
  return new Uint8Array(buffer);
}

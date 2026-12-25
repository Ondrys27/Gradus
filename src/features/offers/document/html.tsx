"use client";

import { PrintPaper } from "@/features/invoices/document/html";
import type { OfferDocument } from "./model";
import { OfferTemplate } from "./template";

/** The offer's page in the browser (editor, settings, the client's page): the same template as the PDF. */
export function OfferPaper({
  doc,
  className,
  label,
}: {
  doc: OfferDocument;
  className?: string;
  label: string;
}) {
  return (
    <PrintPaper className={className} label={label}>
      {(P) => <OfferTemplate doc={doc} P={P} />}
    </PrintPaper>
  );
}

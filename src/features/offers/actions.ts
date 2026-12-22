"use server";

import { z } from "zod";
import { invoiceContext } from "@/features/invoices/server/context";
import { InvoiceError } from "@/features/invoices/errors";
import { OfferError, toOfferFailure, type OfferResult } from "./errors";
import { createInvoiceFromOffer } from "./server/invoice";

/**
 * "Issue an invoice from the offer": the id of the new invoice draft, or a
 * code. The user comes from the session; the right to issue invoices and
 * row level security decide.
 */
export async function createInvoiceFromOfferAction(offerId: string): Promise<OfferResult<string>> {
  if (!z.uuid().safeParse(offerId).success) return { ok: false, error: "offerNotFound" };
  try {
    const ctx = await invoiceContext();
    if (!ctx) return { ok: false, error: "forbidden" };
    return { ok: true, data: await createInvoiceFromOffer(ctx, offerId, "app") };
  } catch (error) {
    if (error instanceof InvoiceError) {
      return { ok: false, error: error.code === "readOnly" ? "readOnly" : "forbidden" };
    }
    const failure = toOfferFailure(error);
    if (failure.error === "unknown" && !(error instanceof OfferError)) {
      console.error("offer to invoice failed", error);
    }
    return failure;
  }
}

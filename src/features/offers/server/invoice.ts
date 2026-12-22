import "server-only";
import { getTranslations } from "next-intl/server";
import { requireEditFinance, type InvoiceContext } from "@/features/invoices/server/context";
import { formatNumber, DEFAULT_FORMAT_SETTINGS } from "@/lib/format";
import { track } from "@/lib/analytics/track";
import type { Json } from "@/types/database";
import { OfferError } from "../errors";
import { INVOICE_MAX_ITEMS, offerToInvoiceItems } from "../logic";
import { loadOffer } from "./send";

/**
 * "Issue an invoice from the offer": a new invoice draft of the deal with the
 * offer's client and its counted items (discounts as their own negative
 * lines, so the invoice comes to the same amount). Written with the user's
 * own client, under the right to issue invoices, like any invoice draft;
 * the invoice editor takes it from there.
 */
export async function createInvoiceFromOffer(
  ctx: InvoiceContext,
  offerId: string,
  via: "app" | "grady" | "mcp",
): Promise<string> {
  await requireEditFinance(ctx);
  const offer = await loadOffer(ctx, offerId);
  if (offer.status === "draft") throw new OfferError("offerNotDraft");
  if (offer.user_id !== ctx.workspaceId) throw new OfferError("forbidden");
  const t = await getTranslations({ locale: offer.locale, namespace: "offers.invoice" });
  const items = offerToInvoiceItems(offer, {
    itemDiscount: (name) => t("itemDiscount", { name }),
    offerDiscount: (rate) =>
      rate === null
        ? t("offerDiscount", { number: offer.number ?? "" })
        : t("offerDiscountAt", {
            number: offer.number ?? "",
            rate: `${formatNumber(rate, { decimals: Number.isInteger(rate) ? 0 : 2 }, DEFAULT_FORMAT_SETTINGS)} %`,
          }),
  });
  if (!items.length) throw new OfferError("offerEmpty");
  if (items.length > INVOICE_MAX_ITEMS) throw new OfferError("tooManyItems");
  const { data, error } = await ctx.supabase
    .from("invoices")
    .insert({
      user_id: ctx.workspaceId,
      status: "draft",
      number: null,
      amount: 0,
      currency: offer.currency,
      customer: offer.customer as NonNullable<Json>,
      contact_id: offer.contact_id,
      deal_id: offer.deal_id,
      items: items as unknown as NonNullable<Json>,
      vat_mode: offer.vat_mode,
      locale: offer.locale,
      note: offer.number ? t("note", { number: offer.number }) : null,
    })
    .select("id")
    .single();
  if (error) throw error;
  await track("offer_invoiced", { items: Math.min(items.length, 100), via });
  return data.id;
}

import type { InvoiceItem } from "@/features/invoices/totals";
import type { InvoiceParty } from "@/features/invoices/types";
import type { PriceItem } from "@/features/price-lists/types";
import { discountShares, itemCounts, offerLine } from "./totals";
import {
  OFFER_LIMITS,
  type OfferDisplayStatus,
  type OfferGroup,
  type OfferItem,
  type OfferLine,
  type OfferRow,
} from "./types";

/**
 * The rules of offers without React or the database (Vitest): the status a
 * person sees, items from a price list, the "changed price" mark, the sums
 * of groups, the invoice made from an offer and the e-mail's template.
 */

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

type StatusInput = Pick<OfferRow, "status" | "valid_until" | "superseded_by">;

/**
 * Draft, sent, viewed, accepted and declined are stored; a sent or viewed
 * offer past its last valid day has expired, and one replaced by a newer
 * version sent to the client is superseded. Both are worked out, never stored.
 */
export function offerDisplayStatus(offer: StatusInput, today: string): OfferDisplayStatus {
  if (offer.status === "sent" || offer.status === "viewed") {
    if (offer.superseded_by) return "superseded";
    if (offer.valid_until && offer.valid_until < today) return "expired";
  }
  return offer.status;
}

/** Whether the client may still answer it (the public page's buttons). */
export function offerAwaitsDecision(offer: StatusInput, today: string): boolean {
  const status = offerDisplayStatus(offer, today);
  return status === "sent" || status === "viewed";
}

/** The tone of a status pill. */
export function offerStatusTone(
  status: OfferDisplayStatus,
): "neutral" | "violet" | "teal" | "green" | "pink" | "gold" {
  switch (status) {
    case "draft":
      return "neutral";
    case "sent":
      return "violet";
    case "viewed":
      return "teal";
    case "accepted":
      return "green";
    case "declined":
      return "pink";
    case "expired":
      return "gold";
    case "superseded":
      return "neutral";
  }
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export function newLineId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Money on an offer has two decimals; a price list may have four. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function emptyItem(): OfferItem {
  return {
    id: newLineId(),
    kind: "item",
    name: "",
    description: null,
    quantity: 1,
    unit: "ks",
    unit_price: 0,
    vat_rate: 0,
    discount: null,
    optional: false,
    selected: false,
    source: null,
  };
}

export function emptyGroup(name = ""): OfferGroup {
  return { id: newLineId(), kind: "group", name };
}

/**
 * An item of a price list as a row of the offer: a copy (name, description,
 * unit, price rounded to cents, rate), with where it came from. Without a
 * rate on the list the offer's default rate applies (0 without VAT).
 */
export function itemFromPriceItem(
  item: Pick<PriceItem, "id" | "price_list_id" | "name" | "description" | "unit" | "unit_price" | "vat_rate" | "code">,
  options: { vat: boolean; defaultRate: number; quantity?: number },
): OfferItem {
  return {
    id: newLineId(),
    kind: "item",
    name: item.name.slice(0, OFFER_LIMITS.itemName),
    description: item.description ? item.description.slice(0, OFFER_LIMITS.description) : null,
    quantity: roundQuantity(Math.min(OFFER_LIMITS.quantity, Math.max(0, options.quantity ?? 1))),
    unit: item.unit.slice(0, OFFER_LIMITS.unit),
    unit_price: Math.min(OFFER_LIMITS.price, roundMoney(Number(item.unit_price))),
    vat_rate: options.vat ? (item.vat_rate ?? options.defaultRate) : 0,
    discount: null,
    optional: false,
    selected: false,
    source: {
      price_list_id: item.price_list_id,
      item_id: item.id,
      price: Number(item.unit_price),
      code: item.code,
    },
  };
}

/** The price differs from the list's price at the time the item was added (marked in the editor). */
export function priceChanged(item: OfferItem): boolean {
  return item.source !== null && roundMoney(item.source.price) !== item.unit_price;
}

/** The group each item belongs to (the nearest heading above it), null before the first heading. */
export function groupOf(lines: readonly OfferLine[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  let current: string | null = null;
  for (const line of lines) {
    if (line.kind === "group") current = line.id;
    else out.set(line.id, current);
  }
  return out;
}

/** The counted items of every group after their own discounts (shown under the group). */
export function groupSubtotals(lines: readonly OfferLine[]): Map<string, number> {
  const sums = new Map<string, number>();
  let current: string | null = null;
  let cents = 0;
  const close = () => {
    if (current) sums.set(current, cents / 100);
  };
  for (const line of lines) {
    if (line.kind === "group") {
      close();
      current = line.id;
      cents = 0;
    } else if (itemCounts(line)) {
      cents += Math.round(offerLine(line).net * 100);
    }
  }
  close();
  return sums;
}

/** Rows a person may have left half done: an item without a name is dropped before saving. */
export function cleanLines(lines: readonly OfferLine[]): OfferLine[] {
  return lines
    .filter((line) => line.name.trim() !== "" || (line.kind === "item" && line.unit_price > 0))
    .map((line) =>
      line.kind === "group"
        ? { ...line, name: line.name.trim().slice(0, OFFER_LIMITS.itemName) }
        : {
            ...line,
            name: line.name.trim().slice(0, OFFER_LIMITS.itemName),
            unit: line.unit.trim().slice(0, OFFER_LIMITS.unit) || "ks",
            description: line.description?.trim() ? line.description.trim().slice(0, OFFER_LIMITS.description) : null,
            quantity: roundQuantity(Math.min(OFFER_LIMITS.quantity, Math.max(0, line.quantity))),
            unit_price: roundMoney(Math.min(OFFER_LIMITS.price, Math.max(0, line.unit_price))),
            vat_rate: roundMoney(Math.min(100, Math.max(0, line.vat_rate))),
            discount:
              line.discount && line.discount.value > 0
                ? {
                    type: line.discount.type,
                    value: roundMoney(
                      line.discount.type === "percent"
                        ? Math.min(100, line.discount.value)
                        : Math.min(OFFER_LIMITS.price * 1000, line.discount.value),
                    ),
                  }
                : null,
            selected: line.optional ? line.selected : false,
          },
    );
}

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------

type ContactLike = {
  company_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  company_reg_no?: string | null;
  vat_no?: string | null;
  address?: string | null;
  city?: string | null;
  postal_code?: string | null;
  country_code?: string | null;
  email?: string | null;
};

/** The client of an offer from the deal's contact: the company, else the person. */
export function customerFromContact(contact: ContactLike | null | undefined): InvoiceParty {
  if (!contact) return {};
  const person = [contact.first_name, contact.last_name].filter(Boolean).join(" ").trim();
  const party: InvoiceParty = {
    name: contact.company_name?.trim() || person || undefined,
    company_reg_no: contact.company_reg_no ?? undefined,
    vat_no: contact.vat_no ?? undefined,
    street: contact.address ?? undefined,
    city: contact.city ?? undefined,
    postal_code: contact.postal_code ?? undefined,
    country: contact.country_code ?? undefined,
    email: contact.email ?? undefined,
  };
  return Object.fromEntries(
    Object.entries(party).filter(([, value]) => typeof value === "string" && value.trim() !== ""),
  ) as InvoiceParty;
}

// ---------------------------------------------------------------------------
// Invoice from an offer
// ---------------------------------------------------------------------------

export type InvoiceLabels = {
  /** "Sleva – {name}" for the discount of one item. */
  itemDiscount: (name: string) => string;
  /** "Sleva na nabídku" (with the rate when there are several). */
  offerDiscount: (rate: number | null) => string;
};

/** Most items an invoice holds (invoice_items_valid). */
export const INVOICE_MAX_ITEMS = 100;

/**
 * The offer's counted items as the lines of an invoice draft, so the
 * invoice's totals come out the same: an item with a discount is the item at
 * its price and a negative line of the discount at its rate; the offer's
 * discount is one negative line per VAT rate with exactly its share.
 * Headings and optional items the client did not tick are left out.
 */
export function offerToInvoiceItems(
  offer: Pick<OfferRow, "items" | "vat_mode" | "discount_kind" | "discount_value">,
  labels: InvoiceLabels,
): InvoiceItem[] {
  const out: InvoiceItem[] = [];
  for (const line of offer.items) {
    if (line.kind !== "item" || !itemCounts(line)) continue;
    const rate = offer.vat_mode === "vat" ? line.vat_rate : 0;
    out.push({
      id: newLineId(),
      name: line.name.slice(0, 200),
      quantity: line.quantity,
      unit: line.unit,
      unit_price: line.unit_price,
      vat_rate: rate,
    });
    const { discount } = offerLine(line);
    if (discount > 0) {
      out.push({
        id: newLineId(),
        name: labels.itemDiscount(line.name).slice(0, 200),
        quantity: 1,
        unit: "",
        unit_price: -discount,
        vat_rate: rate,
      });
    }
  }
  const shares = discountShares(offer.items, offer.vat_mode, offer.discount_kind, offer.discount_value);
  for (const share of shares) {
    out.push({
      id: newLineId(),
      name: labels.offerDiscount(shares.length > 1 ? share.rate : null).slice(0, 200),
      quantity: 1,
      unit: "",
      unit_price: -share.amount,
      vat_rate: offer.vat_mode === "vat" ? share.rate : 0,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// E-mail
// ---------------------------------------------------------------------------

export type EmailTexts = (
  key: "subject" | "subjectNoNumber" | "body",
  values: Record<string, string>,
) => string;

/** The e-mail's subject and text from the template; the link to the page is added below by the server. */
export function offerEmailTemplate(
  offer: Pick<OfferRow, "number" | "title" | "version">,
  company: string,
  sender: string,
  texts: EmailTexts,
): { subject: string; body: string } {
  const values = {
    number: offer.number ?? "",
    title: offer.title,
    company,
    sender,
  };
  return {
    subject: (offer.number ? texts("subject", values) : texts("subjectNoNumber", values)).slice(0, 200),
    body: texts("body", values).slice(0, 5000),
  };
}

/** The visible number of a version: "N-2026-0001", "N-2026-0001 (v2)". */
export function offerNumberLabel(offer: Pick<OfferRow, "number" | "version">, draft: string): string {
  if (!offer.number) return draft;
  return offer.version > 1 ? `${offer.number} (v${offer.version})` : offer.number;
}

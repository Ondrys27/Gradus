import type { InvoiceParty } from "@/features/invoices/types";
import { cleanLines } from "./logic";
import { offerDraftSchema, type OfferDraft, type OfferDraftInput } from "./schemas";
import type { OfferDiscount, OfferLine, OfferLocale, OfferRow } from "./types";

/**
 * The editor's state of a draft and its small rules (Vitest): what is
 * typed is kept as it is, `toDraft` cleans it into what is saved.
 */

export const PARTY_FIELDS = [
  "name",
  "company_reg_no",
  "vat_no",
  "street",
  "city",
  "postal_code",
  "country",
  "email",
] as const;
export type PartyField = (typeof PARTY_FIELDS)[number];

export type EditorState = {
  title: string;
  contactId: string | null;
  customer: Record<PartyField, string>;
  items: OfferLine[];
  currency: string;
  locale: OfferLocale;
  discount: OfferDiscount | null;
  validUntil: string | null;
};

export function partyFields(party: InvoiceParty): Record<PartyField, string> {
  return Object.fromEntries(PARTY_FIELDS.map((key) => [key, party[key] ?? ""])) as Record<PartyField, string>;
}

export function stateFromOffer(offer: OfferRow): EditorState {
  return {
    title: offer.title,
    contactId: offer.contact_id,
    customer: partyFields(offer.customer),
    items: offer.items,
    currency: offer.currency,
    locale: offer.locale,
    discount:
      offer.discount_kind && offer.discount_value !== null
        ? { type: offer.discount_kind, value: offer.discount_value }
        : null,
    validUntil: offer.valid_until,
  };
}

/** What is saved, before the schema: clean lines, a discount only when it is more than nothing. */
export function toDraft(state: EditorState): OfferDraftInput {
  const customer = Object.fromEntries(
    PARTY_FIELDS.map((key) => [key, state.customer[key].trim()]),
  ) as Record<PartyField, string>;
  return {
    title: state.title.trim().slice(0, 200),
    contactId: state.contactId,
    customer: { ...customer, country: customer.country.toUpperCase() },
    items: cleanLines(state.items),
    currency: state.currency,
    locale: state.locale,
    discount: state.discount && state.discount.value > 0 ? state.discount : null,
    validUntil: state.validUntil,
  };
}

/** The draft as it is saved (throws on what the schema refuses). */
export function parseDraft(state: EditorState): OfferDraft {
  return offerDraftSchema.parse(toDraft(state));
}

/** The line `id` one place up or down; the rest keep their order. */
export function moveLine(lines: readonly OfferLine[], id: string, step: -1 | 1): OfferLine[] {
  const index = lines.findIndex((line) => line.id === id);
  const target = index + step;
  if (index < 0 || target < 0 || target >= lines.length) return [...lines];
  const next = [...lines];
  const [line] = next.splice(index, 1);
  next.splice(target, 0, line!);
  return next;
}

/** The VAT rate a new item gets: 21 % for a Czech VAT payer, nothing otherwise. */
export function defaultRate(vat: boolean, country: string | undefined): number {
  return vat && (country ?? "CZ") === "CZ" ? 21 : 0;
}

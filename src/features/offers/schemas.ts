import { z } from "zod";
import { invoicePartySchema } from "@/features/invoices/schemas";
import type { InvoiceParty } from "@/features/invoices/types";
import { isCurrencyShape } from "@/lib/currency";
import { OFFER_LIMITS, OFFER_LOCALES, type OfferLine } from "./types";

/**
 * What the editor, Grady and the server write. The same limits as the
 * database (offer_items_valid, the table's checks), so a refusal there is a
 * bug, not a user mistake.
 */

const decimals = (value: number, places: number) =>
  Math.abs(Math.round(value * 10 ** places) - value * 10 ** places) < 1e-6;

const money = (max: number) =>
  z
    .number()
    .finite()
    .min(0)
    .max(max)
    .refine((value) => decimals(value, 2), "priceInvalid");

export const offerDiscountSchema = z
  .object({
    type: z.enum(["percent", "amount"]),
    value: money(OFFER_LIMITS.price * 1000),
  })
  .refine((discount) => discount.type !== "percent" || discount.value <= 100, "discountInvalid");

export const offerItemSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.literal("item"),
  name: z.string().trim().max(OFFER_LIMITS.itemName),
  description: z.string().trim().max(OFFER_LIMITS.description).nullable(),
  quantity: z
    .number()
    .finite()
    .min(0)
    .max(OFFER_LIMITS.quantity)
    .refine((value) => decimals(value, 3), "quantityInvalid"),
  unit: z.string().trim().max(OFFER_LIMITS.unit),
  unit_price: money(OFFER_LIMITS.price),
  vat_rate: z
    .number()
    .finite()
    .min(0)
    .max(100)
    .refine((value) => decimals(value, 2), "rateInvalid"),
  discount: offerDiscountSchema.nullable(),
  optional: z.boolean(),
  selected: z.boolean(),
  source: z
    .object({
      price_list_id: z.string().max(64),
      item_id: z.string().min(1).max(64),
      price: z.number().finite(),
      code: z.string().max(40).nullable(),
    })
    .nullable(),
});

export const offerGroupSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.literal("group"),
  name: z.string().trim().max(OFFER_LIMITS.itemName),
});

export const offerLineSchema = z.discriminatedUnion("kind", [offerItemSchema, offerGroupSchema]);

export const offerDraftSchema = z.object({
  title: z.string().trim().max(OFFER_LIMITS.title),
  contactId: z.uuid().nullable(),
  customer: invoicePartySchema,
  items: z.array(offerLineSchema).max(OFFER_LIMITS.lines),
  currency: z
    .string()
    .length(3)
    .transform((value) => value.toUpperCase())
    .refine(isCurrencyShape),
  locale: z.enum(OFFER_LOCALES),
  discount: offerDiscountSchema.nullable(),
  validUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});
export type OfferDraftInput = z.input<typeof offerDraftSchema>;
export type OfferDraft = z.output<typeof offerDraftSchema>;

/** The party without empty fields, as the offer stores it. */
export function compactParty(party: Record<string, string | null | undefined>): InvoiceParty {
  return Object.fromEntries(
    Object.entries(party).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ) as InvoiceParty;
}

/** The columns of a draft as the client writes them. */
export function draftColumns(draft: OfferDraft) {
  return {
    title: draft.title,
    contact_id: draft.contactId,
    customer: compactParty(draft.customer),
    items: draft.items as OfferLine[],
    currency: draft.currency,
    locale: draft.locale,
    discount_kind: draft.discount?.type ?? null,
    discount_value: draft.discount?.value ?? null,
    valid_until: draft.validUntil,
  };
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .nullish()
    .transform((value) => value || null);

export const offerProfileSchema = z.object({
  intro_text: optionalText(OFFER_LIMITS.text),
  closing_text: optionalText(OFFER_LIMITS.text),
  valid_days: z.number().int().min(1).max(OFFER_LIMITS.validDays),
  number_prefix: z.string().trim().regex(/^[A-Za-z0-9-]{0,10}$/, "prefixInvalid"),
  accent_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "colorInvalid"),
  footer_text: optionalText(OFFER_LIMITS.footer),
  show_logo: z.boolean(),
  signature_name: optionalText(OFFER_LIMITS.signature),
  signature_title: optionalText(OFFER_LIMITS.signature),
  signature_phone: z
    .string()
    .regex(/^\+[1-9][0-9]{6,14}$/, "phoneInvalid")
    .nullish()
    .transform((value) => value || null),
});
export type OfferProfileInput = z.input<typeof offerProfileSchema>;

export const offerEmailSchema = z.object({
  to: z.email("emailInvalid").max(254),
  subject: z.string().trim().min(1, "subjectRequired").max(200, "tooLong"),
  body: z.string().trim().min(1, "bodyRequired").max(5000, "tooLong"),
  ccSelf: z.boolean(),
});
export type OfferEmailInput = z.input<typeof offerEmailSchema>;

/** The client's answer on the public page. `website` is a field people never see. */
export const offerDecisionSchema = z.object({
  decision: z.enum(["accept", "decline"]),
  selected: z.array(z.string().min(1).max(64)).max(OFFER_LIMITS.lines).default([]),
  name: z.string().trim().max(OFFER_LIMITS.decisionName).default(""),
  message: z.string().trim().max(OFFER_LIMITS.decisionMessage).default(""),
  website: z.string().max(500).optional(),
  /** When the page was drawn (ms); an answer within seconds is a bot's. */
  renderedAt: z.number().int().positive(),
});
export type OfferDecisionInput = z.input<typeof offerDecisionSchema>;

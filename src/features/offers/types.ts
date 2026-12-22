import type { InvoiceParty } from "@/features/invoices/types";

/**
 * Offers (36.4) as the app reads them: one row per version of an offer, its
 * items copied from the price lists (a later change of a price never reaches
 * a sent offer), totals computed by the database. No zod here, so the list,
 * the pipeline card and the analytics catalog can use the names.
 */

/** The editor of one offer (no menu item: reached from the deal, the card and Finance). */
export function offerPath(id: string): string {
  return `/app/pipeline/nabidky/${id}`;
}

/** Settings → Work → Offers: the look of the offers (owner). */
export const OFFER_SETTINGS_PATH = "/app/nastaveni/prace/nabidky";

/** The public page of an offer for the client. */
export function publicOfferPath(token: string): string {
  return `/n/${token}`;
}

export const OFFER_STATUSES = ["draft", "sent", "viewed", "accepted", "declined"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

/** What a person sees: the stored status, or the worked out "expired" and "superseded". */
export const OFFER_DISPLAY_STATUSES = [...OFFER_STATUSES, "expired", "superseded"] as const;
export type OfferDisplayStatus = (typeof OFFER_DISPLAY_STATUSES)[number];

/** The filter of the list in Finance → Offers. */
export const OFFER_FILTERS = ["all", "draft", "sent", "viewed", "accepted", "declined", "expired"] as const;
export type OfferFilter = (typeof OFFER_FILTERS)[number];

export type OfferVatMode = "none" | "vat";
export type OfferLocale = "cs" | "en";
export const OFFER_LOCALES = ["cs", "en"] as const;

export type OfferDiscount = { type: "percent" | "amount"; value: number };

/**
 * Where an item came from: the price list, its item and the list's price at
 * the moment it was added. Kept for the "changed price" mark and, later, for
 * the stock (docs/sklad.md): an item of the price list may become a stock item.
 */
export type OfferItemSource = {
  price_list_id: string;
  item_id: string;
  price: number;
  code: string | null;
};

export type OfferItem = {
  id: string;
  kind: "item";
  name: string;
  description: string | null;
  /** Up to three decimals. */
  quantity: number;
  unit: string;
  /** Without VAT, up to two decimals, never negative. */
  unit_price: number;
  /** Percent; ignored without VAT. */
  vat_rate: number;
  discount: OfferDiscount | null;
  /** The client may tick it on the offer's page; counted only when selected. */
  optional: boolean;
  selected: boolean;
  source: OfferItemSource | null;
};

/** The heading of a group of items ("Etapa 1"); the items under it until the next heading belong to it. */
export type OfferGroup = { id: string; kind: "group"; name: string };

export type OfferLine = OfferItem | OfferGroup;

export type OfferSignature = { name?: string; title?: string; phone?: string };

/** What an offer prints of the company: frozen when it is sent. */
export type OfferSnapshot = {
  supplier?: InvoiceParty & { vat_payer?: boolean; phone?: string };
  intro?: string;
  closing?: string;
  footer?: string;
  accent?: string;
  valid_days?: number;
  signature?: OfferSignature;
  logo_url?: string;
};

export type OfferRow = {
  id: string;
  user_id: string;
  deal_id: string;
  contact_id: string | null;
  root_id: string;
  version: number;
  number: string | null;
  status: OfferStatus;
  title: string;
  currency: string;
  locale: OfferLocale;
  customer: InvoiceParty;
  items: OfferLine[];
  discount_kind: OfferDiscount["type"] | null;
  discount_value: number | null;
  vat_mode: OfferVatMode;
  items_total: number;
  discount_total: number;
  subtotal: number;
  vat_total: number;
  total: number;
  snapshot: OfferSnapshot;
  valid_until: string | null;
  sent_at: string | null;
  last_sent_at: string | null;
  viewed_at: string | null;
  view_count: number;
  decided_at: string | null;
  decision_name: string | null;
  decision_message: string | null;
  superseded_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export const OFFER_COLUMNS =
  "id, user_id, deal_id, contact_id, root_id, version, number, status, title, currency, locale, customer, items, discount_kind, discount_value, vat_mode, items_total, discount_total, subtotal, vat_total, total, snapshot, valid_until, sent_at, last_sent_at, viewed_at, view_count, decided_at, decision_name, decision_message, superseded_by, created_by, created_at, updated_at";

/** A row of a list (deal detail, Finance → Offers): no items. */
export type OfferListRow = Pick<
  OfferRow,
  | "id"
  | "deal_id"
  | "root_id"
  | "version"
  | "number"
  | "status"
  | "title"
  | "currency"
  | "subtotal"
  | "total"
  | "valid_until"
  | "sent_at"
  | "viewed_at"
  | "decided_at"
  | "decision_name"
  | "decision_message"
  | "superseded_by"
  | "created_at"
  | "updated_at"
> & { customer: InvoiceParty };

export const OFFER_LIST_COLUMNS =
  "id, deal_id, root_id, version, number, status, title, currency, subtotal, total, valid_until, sent_at, viewed_at, decided_at, decision_name, decision_message, superseded_by, created_at, updated_at, customer";

export type OfferProfile = {
  user_id: string;
  intro_text: string | null;
  closing_text: string | null;
  valid_days: number;
  number_prefix: string;
  accent_color: string;
  footer_text: string | null;
  show_logo: boolean;
  signature_name: string | null;
  signature_title: string | null;
  signature_phone: string | null;
};

export const OFFER_PROFILE_COLUMNS =
  "user_id, intro_text, closing_text, valid_days, number_prefix, accent_color, footer_text, show_logo, signature_name, signature_title, signature_phone";

export const DEFAULT_OFFER_PROFILE: Omit<OfferProfile, "user_id"> = {
  intro_text: null,
  closing_text: null,
  valid_days: 14,
  number_prefix: "N-",
  accent_color: "#3B5BDB",
  footer_text: null,
  show_logo: true,
  signature_name: null,
  signature_title: null,
  signature_phone: null,
};

export const OFFER_LIMITS = {
  title: 200,
  lines: 200,
  itemName: 200,
  description: 1000,
  unit: 20,
  quantity: 1_000_000,
  price: 1_000_000_000,
  text: 4000,
  footer: 500,
  signature: 120,
  validDays: 365,
  decisionName: 120,
  decisionMessage: 2000,
} as const;

/** Numbers come back from PostgREST as numbers or strings; the app wants numbers. */
export function toOfferRow(row: Record<string, unknown>): OfferRow {
  const record = row as unknown as OfferRow;
  return {
    ...record,
    discount_value: record.discount_value === null ? null : Number(record.discount_value),
    items_total: Number(record.items_total),
    discount_total: Number(record.discount_total),
    subtotal: Number(record.subtotal),
    vat_total: Number(record.vat_total),
    total: Number(record.total),
    customer: (record.customer ?? {}) as InvoiceParty,
    snapshot: (record.snapshot ?? {}) as OfferSnapshot,
    items: Array.isArray(record.items) ? record.items : [],
  };
}

export function toOfferListRow(row: Record<string, unknown>): OfferListRow {
  const record = row as unknown as OfferListRow;
  return {
    ...record,
    subtotal: Number(record.subtotal),
    total: Number(record.total),
    customer: (record.customer ?? {}) as InvoiceParty,
  };
}

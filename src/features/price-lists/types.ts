/**
 * Price lists (36.3): what a business sells and for how much, kept next to
 * the deals. A list has one currency; its items carry a unit price WITHOUT
 * VAT and, for a VAT payer, the rate in percent. Archived = hidden, never lost.
 */

export const PRICE_LIST_COLUMNS =
  "id, name, currency, note, position, archived_at, created_at, updated_at";
export const PRICE_ITEM_COLUMNS =
  "id, price_list_id, name, description, unit, unit_price, vat_rate, code, position, archived_at";

export type PriceList = {
  id: string;
  name: string;
  currency: string;
  note: string | null;
  position: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PriceItem = {
  id: string;
  price_list_id: string;
  name: string;
  description: string | null;
  unit: string;
  unit_price: number;
  vat_rate: number | null;
  code: string | null;
  position: number;
  archived_at: string | null;
};

/** The units offered first; any other text up to 20 characters is a unit of its own. */
export const STANDARD_UNITS = ["ks", "hod", "m²", "km", "den"] as const;
export const DEFAULT_UNIT = "ks";

export const LIMITS = {
  listName: 120,
  note: 2000,
  itemName: 200,
  description: 1000,
  unit: 20,
  code: 40,
  /** Items one save, paste or Grady call writes. */
  perBatch: 500,
  /** Items one imported file brings. */
  perImport: 2000,
  /** Active and archived items in one list (the database refuses more). */
  perList: 5000,
  lists: 200,
  /** Size of an imported file. */
  importBytes: 2 * 1024 * 1024,
  vatRate: 100,
  price: 999_999_999_999,
} as const;

/** What the editor knows about one row before it is saved. */
export type ItemDraft = {
  name: string;
  description: string | null;
  unit: string;
  unit_price: number;
  vat_rate: number | null;
  code: string | null;
};

export const PRICE_LISTS_PARAM = "priceLists";

import type { ItemDraft } from "./types";

/** A sample list for the empty state; its texts are translations (`priceLists.sample.*`). */
export type SampleTexts = {
  name: string;
  items: Record<string, { name: string; description: string; unit: string; price: string; code: string }>;
};

/** The sample's items as drafts; the VAT rate is the company's only when it pays VAT. */
export function sampleItems(texts: SampleTexts, vatRate: number | null): ItemDraft[] {
  return Object.values(texts.items).map((item) => ({
    name: item.name,
    description: item.description || null,
    unit: item.unit,
    unit_price: Number(item.price),
    vat_rate: vatRate,
    code: item.code || null,
  }));
}

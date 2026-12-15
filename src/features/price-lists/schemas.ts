import { z } from "zod";
import { isCurrencyShape } from "@/lib/currency";
import { DEFAULT_UNIT, LIMITS } from "./types";

/** One item as the editor, an import and Grady write it. */
export const itemDraftSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.itemName),
  description: z
    .string()
    .trim()
    .max(LIMITS.description)
    .nullish()
    .transform((value) => value || null),
  unit: z
    .string()
    .trim()
    .max(LIMITS.unit)
    .optional()
    .transform((value) => value || DEFAULT_UNIT),
  unit_price: z.number().min(0).max(LIMITS.price).default(0),
  vat_rate: z.number().min(0).max(LIMITS.vatRate).nullish().transform((value) => value ?? null),
  code: z
    .string()
    .trim()
    .max(LIMITS.code)
    .nullish()
    .transform((value) => value || null),
});
export type ItemDraftInput = z.input<typeof itemDraftSchema>;

export const listInputSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.listName),
  currency: z
    .string()
    .length(3)
    .transform((value) => value.toUpperCase())
    .refine(isCurrencyShape),
  note: z
    .string()
    .trim()
    .max(LIMITS.note)
    .nullish()
    .transform((value) => value || null),
});
export type ListInput = z.output<typeof listInputSchema>;

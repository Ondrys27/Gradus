import { z } from "zod";
import type { CatalogPlan, Money } from "@/config/pricing";
import { INDUSTRY_KEYS } from "@/features/onboarding/industries";
import { isCurrencyCode } from "@/lib/currency";
import { COMPANY_NAME_MAX } from "./spaces";

/**
 * "Add a company" (38.1): a second (third…) own company under the same
 * account. Decided 2027-01-01: for now an added company is free, rides on the
 * person's plan and trial, and has none of its own; the only limit is the
 * abuse cap of the administration (owned_spaces_cap, 10 unless set). The
 * plan catalog already carries what a price would need (`included_spaces`,
 * `per_space`), and this is the one place that asks it.
 */

export const SPACE_LOCALES = ["cs", "en"] as const;
export type SpaceLocale = (typeof SPACE_LOCALES)[number];

/** What the dialog sends: the name is required, the rest has defaults. */
export const createSpaceInput = z.object({
  name: z.string().trim().min(1).max(COMPANY_NAME_MAX),
  industry: z.enum(INDUSTRY_KEYS).nullable().default(null),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((code) => isCurrencyCode(code)),
  locale: z.enum(SPACE_LOCALES),
});
export type CreateSpaceInput = z.infer<typeof createSpaceInput>;

/** Why a company can not be added now. */
export type SpaceCreateBlock =
  /** The account is read only (trial over, over a limit): nothing new. */
  | "readOnly"
  /** The cap of own companies per account (the own space counts). */
  | "cap"
  /** The plan covers no more own companies and sells none (prepared, not in use yet). */
  | "plan";

export type SpaceCreateVerdict =
  | { allowed: true }
  | {
      allowed: false;
      reason: SpaceCreateBlock;
      /** The monthly price of a further company, when the plan would sell one (not charged yet). */
      price?: Money | null;
    };

/**
 * May the account add one more own company? `owned` counts its own companies
 * with the own space (space_can_create()), `cap` is the administration's
 * limit, `plan` the published catalog's plan of the account (null for plans
 * outside the catalog, such as beta: no catalog limit then).
 */
export function canCreateSpace(input: {
  owned: number;
  cap: number;
  readOnly: boolean;
  plan: Pick<CatalogPlan, "included_spaces" | "per_space"> | null;
}): SpaceCreateVerdict {
  if (input.readOnly) return { allowed: false, reason: "readOnly" };
  if (input.owned >= input.cap) return { allowed: false, reason: "cap" };
  const included = input.plan?.included_spaces ?? null;
  if (included === null || input.owned < included) return { allowed: true };
  // Past what the price covers: a further company would be paid for, which
  // is not sold yet (no checkout for it); until then it is simply refused.
  return { allowed: false, reason: "plan", price: input.plan?.per_space ?? null };
}

/** The technical account of a company (the admin API needs an address; nothing is ever sent there). */
export const SPACE_ACCOUNT_DOMAIN = "spaces.gradus.local";

export function spaceAccountEmail(id: string): string {
  return `space-${id}@${SPACE_ACCOUNT_DOMAIN}`;
}

export { SPACE_INTRO_KEY, takeSpaceIntro } from "./space-intro";

/** How long an archived company can be brought back (space_restore()). */
export const SPACE_RESTORE_DAYS = 30;

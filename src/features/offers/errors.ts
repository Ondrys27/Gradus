/**
 * What can go wrong with offers, as keys under `offers.errors`. Routes and
 * server actions return these instead of throwing (Next.js hides thrown
 * messages in production); the client page has its own under `offers.public`.
 */
export const OFFER_ERROR_CODES = [
  "forbidden",
  "readOnly",
  "invalid",
  "dealNotFound",
  "offerNotFound",
  "offerNotDraft",
  "offerNumbered",
  "offerDecided",
  "offerSuperseded",
  "offerExpired",
  "offerEmpty",
  "offersLimit",
  "noRecipient",
  "pdfFailed",
  "sendFailed",
  "tooManyItems",
  "rateLimited",
  "unknown",
] as const;
export type OfferErrorCode = (typeof OFFER_ERROR_CODES)[number];

export type OfferResult<T> = { ok: true; data: T } | { ok: false; error: OfferErrorCode };

export class OfferError extends Error {
  constructor(readonly code: OfferErrorCode) {
    super(`offer_${code}`);
    this.name = "OfferError";
  }
}

/** Database messages and the codes they stand for; the first match wins. */
const DATABASE_ERRORS: [string, OfferErrorCode][] = [
  ["offer_not_found", "offerNotFound"],
  ["offer_numbered", "offerNumbered"],
  ["offer_sent", "offerNotDraft"],
  ["offerNotDraft", "offerNotDraft"],
  ["offer_decided", "offerDecided"],
  ["offer_superseded", "offerSuperseded"],
  ["offer_expired", "offerExpired"],
  ["offers_limit", "offersLimit"],
  ["offer_refs_mismatch", "dealNotFound"],
  ["dealNotFound", "dealNotFound"],
  ["rate_limited", "rateLimited"],
  ["section_access_denied", "forbidden"],
  ["insufficient_privilege", "forbidden"],
  ["row-level security", "forbidden"],
  ["permission denied", "forbidden"],
  ["read_only", "readOnly"],
  ["offer_items_valid", "invalid"],
  ["check constraint", "invalid"],
];

/** Anything thrown, as a code the screen can name. */
export function offerErrorCode(error: unknown): OfferErrorCode {
  if (error instanceof OfferError) return error.code;
  if (error && typeof error === "object" && "code" in error) {
    const code = String((error as { code: unknown }).code);
    if ((OFFER_ERROR_CODES as readonly string[]).includes(code)) return code as OfferErrorCode;
  }
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error ?? "");
  const known = DATABASE_ERRORS.find(([text]) => message.includes(text));
  return known ? known[1] : "unknown";
}

export function toOfferFailure(error: unknown): { ok: false; error: OfferErrorCode } {
  return { ok: false, error: offerErrorCode(error) };
}

/** On the client: the data, or an OfferError the screen can name. */
export function unwrapOffer<T>(result: OfferResult<T>): T {
  if (result.ok) return result.data;
  throw new OfferError(result.error);
}

import { createHash, createHmac } from "node:crypto";

/**
 * The secret of an offer's public page (/n/<token>): an HMAC of the offer's
 * id under the server's key, so every e-mail of the same version carries the
 * same link without the token being stored. The database keeps only a
 * SHA-256 of it; a read of the database gives no link away, and the key
 * alone makes none without an offer's id. 43 characters of base64url.
 */

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export function offerTokenFor(offerId: string, key: string): string {
  if (!key) throw new Error("no key for offer links");
  return createHmac("sha256", key).update(`gradus-offer-public:${offerId}`).digest("base64url");
}

/** Whether a string can be a token at all (checked before any hashing or lookup). */
export function isOfferToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_SHAPE.test(value);
}

/** What the database stores and looks a token up by: lowercase hex SHA-256. */
export function offerTokenHash(token: string): string {
  return createHash("sha256").update(`gradus-offer:${token}`).digest("hex");
}

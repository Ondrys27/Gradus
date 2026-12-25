import "server-only";
import { isOfferToken, offerTokenFor, offerTokenHash } from "../tokens";
import { publicOfferPath } from "../types";

/** The server's key for the links of offers (the same secret the booking links use). */
function linkKey(): string {
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return key;
}

export function offerTokenOf(offerId: string): string {
  return offerTokenFor(offerId, linkKey());
}

export function offerTokenHashOf(offerId: string): string {
  return offerTokenHash(offerTokenOf(offerId));
}

/** The client's page of one offer version, absolute. */
export function publicOfferUrl(offerId: string, origin: string): string {
  return `${origin}${publicOfferPath(offerTokenOf(offerId))}`;
}

/** The hash a token is looked up by; null for anything that can not be a token. */
export function hashOfToken(token: unknown): string | null {
  return isOfferToken(token) ? offerTokenHash(token) : null;
}

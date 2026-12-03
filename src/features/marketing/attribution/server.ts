import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { PROMO_COOKIE, promoCodeFromParam } from "@/features/promo/link";
import type { Database } from "@/types/database";
import {
  ATTRIBUTION_COOKIE,
  attributionRow,
  decodeAttribution,
  type AttributionRow,
} from "./attribution";

/**
 * The first touch of this visitor (34.3) as a row for the database: from the
 * cookie the middleware wrote on the first visit; without it what this
 * request says (country, device). A partner's code from the promo cookie
 * fills a first touch without one.
 */
export async function currentAttribution(): Promise<AttributionRow> {
  const [store, h] = await Promise.all([cookies(), headers()]);
  return attributionRow(decodeAttribution(store.get(ATTRIBUTION_COOKIE)?.value), {
    country: h.get("x-vercel-ip-country"),
    userAgent: h.get("user-agent"),
    promoCode: promoCodeFromParam(store.get(PROMO_COOKIE)?.value),
  });
}

/**
 * Where a new account came from, written once at registration. A failure
 * only goes to the log: the account never depends on it.
 */
export async function saveSignupAttribution(
  admin: SupabaseClient<Database>,
  userId: string,
): Promise<void> {
  try {
    const row = await currentAttribution();
    const { error } = await admin.from("signup_attribution").insert({ user_id: userId, ...row });
    if (error) console.error("[attribution] saving the account's source failed", error.message);
    // The account carries its source now; the cookie has done its job.
    (await cookies()).delete(ATTRIBUTION_COOKIE);
  } catch (error) {
    console.error("[attribution] saving the account's source threw", error);
  }
}

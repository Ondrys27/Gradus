import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { track } from "@/lib/analytics/track";
import { todayIsoDate, type FormatSettings } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { toFormatSettings, USER_SETTINGS_COLUMNS } from "@/lib/user-settings";
import type { Database } from "@/types/database";
import { OfferError } from "../errors";
import { OFFER_COLUMNS, toOfferRow, type OfferRow } from "../types";
import { hashOfToken } from "./links";

/**
 * The client's page of an offer (/n/<token>), without a session: the server
 * finds the offer by the hash of the link's token with the admin client and
 * hands out only that one version. Viewing and the answer go through the
 * database functions (service role), limited per visitor.
 */

type Admin = SupabaseClient<Database>;

export type PublicOffer = {
  offer: OfferRow;
  /** The owner's formats: the client sees the offer as it was printed. */
  settings: FormatSettings;
  /** Today in the owner's zone (validity). */
  today: string;
  /** The newer version that replaced this one, by its token, when it was sent. */
  supersededBy: string | null;
};

/** Hourly limits per visitor (a keyed hash of the address). */
export const PUBLIC_LIMITS = { view: 120, decide: 10, pdf: 60 } as const;

export async function loadPublicOffer(token: unknown, admin: Admin = createAdminClient()): Promise<PublicOffer | null> {
  const hash = hashOfToken(token);
  if (!hash) return null;
  const { data, error } = await admin
    .from("offers")
    .select(OFFER_COLUMNS)
    .eq("public_token_hash", hash)
    .neq("status", "draft")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const offer = toOfferRow(data);
  const { data: owner } = await admin
    .from("user_settings")
    .select(USER_SETTINGS_COLUMNS)
    .eq("user_id", offer.user_id)
    .maybeSingle();
  const settings = toFormatSettings(owner);
  return {
    offer,
    settings,
    today: todayIsoDate(settings),
    supersededBy: offer.superseded_by,
  };
}

/** Whoever comes in through the link is counted against the visitor's limit, then the view is recorded. */
export async function recordPublicView(token: unknown, clientHash: string, admin: Admin = createAdminClient()) {
  const hash = hashOfToken(token);
  if (!hash) throw new OfferError("offerNotFound");
  const limited = await admin.rpc("offer_rate_take", {
    _client: clientHash,
    _kind: "view",
    _limit: PUBLIC_LIMITS.view,
  });
  if (limited.error) throw limited.error;
  const { data: before } = await admin
    .from("offers")
    .select("id, user_id, created_by, status")
    .eq("public_token_hash", hash)
    .maybeSingle();
  const { data, error } = await admin.rpc("offer_public_view", { _token_hash: hash });
  if (error) throw error;
  if (before?.status === "sent" && data === "viewed") {
    await track("offer_viewed", {}, { userId: before.created_by, ownerId: before.user_id, admin });
  }
  return data;
}

export type PublicDecision = {
  accept: boolean;
  selected: string[];
  name: string;
  message: string;
};

export async function decidePublicOffer(
  token: unknown,
  decision: PublicDecision,
  clientHash: string,
  admin: Admin = createAdminClient(),
): Promise<OfferRow> {
  const hash = hashOfToken(token);
  if (!hash) throw new OfferError("offerNotFound");
  const limited = await admin.rpc("offer_rate_take", {
    _client: clientHash,
    _kind: "decide",
    _limit: PUBLIC_LIMITS.decide,
  });
  if (limited.error) throw limited.error;
  const { data, error } = await admin.rpc("offer_public_decide", {
    _token_hash: hash,
    _accept: decision.accept,
    _selected: decision.selected,
    _name: decision.name,
    _message: decision.message,
  });
  if (error) throw error;
  const offer = toOfferRow(data as unknown as Record<string, unknown>);
  const options = { userId: offer.created_by, ownerId: offer.user_id, admin };
  if (decision.accept) {
    const chosen = offer.items.filter((line) => line.kind === "item" && line.optional && line.selected).length;
    await track("offer_accepted", { optional_chosen: Math.min(chosen, 200), with_message: Boolean(offer.decision_message) }, options);
  } else {
    await track("offer_declined", { with_message: Boolean(offer.decision_message) }, options);
  }
  return offer;
}

/** The PDF of the public page counts against the visitor's limit too. */
export async function takePublicPdf(clientHash: string, admin: Admin = createAdminClient()) {
  const { error } = await admin.rpc("offer_rate_take", {
    _client: clientHash,
    _kind: "pdf",
    _limit: PUBLIC_LIMITS.pdf,
  });
  if (error) throw error;
}

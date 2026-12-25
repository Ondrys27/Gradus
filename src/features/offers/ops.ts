import type { OpsEnv } from "@/lib/ops";
import type { Json } from "@/types/database";
import { customerFromContact, priceChanged } from "./logic";
import { draftColumns, type OfferDraft } from "./schemas";
import {
  OFFER_COLUMNS,
  OFFER_LIST_COLUMNS,
  toOfferListRow,
  toOfferRow,
  type OfferLine,
  type OfferListRow,
  type OfferLocale,
  type OfferRow,
} from "./types";

/**
 * Every write to offers that the client makes (drafts, a new version),
 * shared by the editor and by Grady's tools: the same row level security,
 * the same guard and the same analytics. Sending, the number and the
 * client's answer are the server's (server/*.ts).
 */

export type OfferFrom = "deal" | "card" | "grady" | "mcp";
export type OfferVia = "editor" | "grady" | "mcp";

/** A deal has a handful of offers; its list is bounded, not paged. */
const DEAL_LIMIT = 100;

export async function fetchOffer(env: OpsEnv, id: string): Promise<OfferRow | null> {
  const { data, error } = await env.db.from("offers").select(OFFER_COLUMNS).eq("id", id).maybeSingle();
  // A malformed id is an offer that does not exist.
  if (error && error.code !== "22P02") throw error;
  return data ? toOfferRow(data) : null;
}

export async function fetchDealOffers(env: OpsEnv, dealId: string): Promise<OfferListRow[]> {
  const { data, error } = await env.db
    .from("offers")
    .select(OFFER_LIST_COLUMNS)
    .eq("deal_id", dealId)
    .order("created_at", { ascending: false })
    .limit(DEAL_LIMIT);
  if (error) throw error;
  return data.map(toOfferListRow);
}

function counts(items: readonly OfferLine[]) {
  const lines = items.filter((line) => line.kind === "item");
  return {
    items: Math.min(lines.length, 200),
    groups: Math.min(items.length - lines.length, 200),
    optional: Math.min(lines.filter((line) => line.optional).length, 200),
    changed_prices: Math.min(lines.filter(priceChanged).length, 200),
    from_price_list: Math.min(lines.filter((line) => line.source !== null).length, 200),
  };
}

/**
 * What a new offer of a deal starts with: the deal's name and currency, the
 * client from its primary contact (changeable in the editor).
 */
export async function offerStartOf(
  env: OpsEnv,
  workspaceId: string,
  dealId: string,
): Promise<{ title: string; currency: string; contactId: string | null; customer: OfferRow["customer"] } | null> {
  const { data: deal, error } = await env.db
    .from("deals")
    .select("id, title, currency, contact_id")
    .eq("user_id", workspaceId)
    .eq("id", dealId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error && error.code !== "22P02") throw error;
  if (!deal) return null;
  let customer: OfferRow["customer"] = {};
  if (deal.contact_id) {
    const { data: contact } = await env.db
      .from("contacts")
      .select(
        "company_name, first_name, last_name, company_reg_no, vat_no, address, city, postal_code, country_code, email",
      )
      .eq("id", deal.contact_id)
      .maybeSingle();
    customer = customerFromContact(contact);
  }
  return {
    title: deal.title,
    currency: deal.currency,
    contactId: deal.contact_id,
    customer,
  };
}

export async function createOffer(
  env: OpsEnv,
  input: {
    workspaceId: string;
    dealId: string;
    locale: OfferLocale;
    from: OfferFrom;
    /** Anything the caller already knows; the rest comes from the deal. */
    draft?: Partial<OfferDraft>;
  },
): Promise<OfferRow> {
  const start = await offerStartOf(env, input.workspaceId, input.dealId);
  if (!start) throw Object.assign(new Error("dealNotFound"), { code: "dealNotFound" });
  const draft = input.draft ?? {};
  const items = (draft.items ?? []) as OfferLine[];
  const { data, error } = await env.db
    .from("offers")
    .insert({
      user_id: input.workspaceId,
      deal_id: input.dealId,
      title: draft.title ?? start.title,
      contact_id: draft.contactId !== undefined ? draft.contactId : start.contactId,
      customer: (draft.customer ?? start.customer) as NonNullable<Json>,
      items: items as unknown as NonNullable<Json>,
      currency: draft.currency ?? start.currency,
      locale: draft.locale ?? input.locale,
      discount_kind: draft.discount?.type ?? null,
      discount_value: draft.discount?.value ?? null,
      valid_until: draft.validUntil ?? null,
    })
    .select(OFFER_COLUMNS)
    .single();
  if (error) throw error;
  const made = counts(items);
  env.track("offer_created", {
    from: input.from,
    items: made.items,
    from_price_list: made.from_price_list,
  });
  return toOfferRow(data);
}

/** Saves a draft as it is now (the guard refuses anything but a draft). */
export async function saveOfferDraft(
  env: OpsEnv,
  id: string,
  draft: OfferDraft,
  via: OfferVia,
): Promise<OfferRow> {
  const columns = draftColumns(draft);
  const { data, error } = await env.db
    .from("offers")
    .update({
      ...columns,
      customer: columns.customer as NonNullable<Json>,
      items: columns.items as unknown as NonNullable<Json>,
    })
    .eq("id", id)
    .eq("status", "draft")
    .select(OFFER_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw Object.assign(new Error("offerNotDraft"), { code: "offerNotDraft" });
  const made = counts(columns.items);
  env.track("offer_updated", {
    via,
    items: made.items,
    groups: made.groups,
    optional: made.optional,
    changed_prices: made.changed_prices,
    discount: columns.discount_kind ?? "none",
  });
  return toOfferRow(data);
}

/** Only a draft is ever deleted. */
export async function deleteOfferDraft(env: OpsEnv, id: string): Promise<void> {
  const { data, error } = await env.db
    .from("offers")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error) throw error;
  if (!data.length) throw Object.assign(new Error("offerNotDraft"), { code: "offerNotDraft" });
}

/** Changing a sent offer: version 2 as a draft (or the existing draft of the offer). */
export async function newOfferVersion(env: OpsEnv, id: string): Promise<OfferRow> {
  const { data, error } = await env.db.rpc("offer_new_version", { _offer: id });
  if (error) throw error;
  const row = toOfferRow(data as unknown as Record<string, unknown>);
  env.track("offer_version_created", { version: Math.min(row.version, 1000) });
  return row;
}

import "server-only";
import { getTranslations } from "next-intl/server";
import { bodyToHtml } from "@/features/email/service";
import { loadFormats, type InvoiceContext } from "@/features/invoices/server/context";
import { serverCan } from "@/features/account/server/permissions";
import { isWorkspaceReadOnly } from "@/features/plan/server";
import { track } from "@/lib/analytics/track";
import { sendEmail } from "@/lib/email/resend";
import { siteOrigin } from "@/lib/site-origin";
import { OfferError } from "../errors";
import { OFFER_COLUMNS, toOfferRow, type OfferRow } from "../types";
import { offerTokenHashOf, publicOfferUrl } from "./links";
import { offerFileName, renderOffer } from "./render";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The signed-in user and their workspace (the same context as the invoices). */
export type OfferContext = InvoiceContext;

/** An offer the caller sees (RLS of the deal decides). */
export async function loadOffer(ctx: OfferContext, id: string): Promise<OfferRow> {
  const { data, error } = await ctx.supabase.from("offers").select(OFFER_COLUMNS).eq("id", id).maybeSingle();
  if (error && error.code !== "22P02") throw error;
  if (!data) throw new OfferError("offerNotFound");
  return toOfferRow(data);
}

/** The PDF of an offer as the caller may see it, in the caller's own formats. */
export async function offerPdfFor(ctx: OfferContext, offer: OfferRow): Promise<Uint8Array> {
  const { settings } = await loadFormats(ctx);
  return renderOffer(offer, settings);
}

export type SendOfferInput = {
  offerId: string;
  to: string;
  subject: string;
  body: string;
  ccSelf: boolean;
  via: "editor" | "grady" | "mcp";
};

/**
 * "Send by e-mail": like an invoice. The number is made (once), the PDF is
 * drawn from the offer as it is, the e-mail goes through Resend with the PDF
 * attached, a copy to the sender when asked, replies to the sender; under the
 * text the link to the client's page. Only then the offer is marked sent
 * (offer_mark_sent checks again: the deal's rights and invoices: issue).
 */
export async function sendOfferEmail(ctx: OfferContext, input: SendOfferInput): Promise<OfferRow> {
  let offer = await loadOffer(ctx, input.offerId);
  if (offer.status === "accepted" || offer.status === "declined") throw new OfferError("offerDecided");
  if (offer.superseded_by) throw new OfferError("offerSuperseded");
  if (!offer.items.some((line) => line.kind === "item")) throw new OfferError("offerEmpty");
  if (await isWorkspaceReadOnly(ctx.supabase, offer.user_id)) throw new OfferError("readOnly");
  // The same right as sending an invoice (the database checks it again when the offer is marked sent).
  if (offer.user_id !== ctx.userId) {
    const allowed = await serverCan(ctx.supabase, offer.user_id, "invoices", "issue").catch(() => false);
    if (!allowed) throw new OfferError("forbidden");
  }

  const again = offer.status !== "draft";
  if (!offer.number) {
    const { error } = await ctx.supabase.rpc("offer_assign_number", { _offer: offer.id });
    if (error) throw error;
    offer = await loadOffer(ctx, offer.id);
  }

  const bytes = await offerPdfFor(ctx, offer);
  const link = publicOfferUrl(offer.id, await siteOrigin());
  const t = await getTranslations({ locale: offer.locale, namespace: "offers.email" });
  const intro = t("linkIntro");
  const text = `${input.body}\n\n${intro}\n${link}`;
  const html = `${bodyToHtml(input.body)}<p>${escapeHtml(intro)}<br><a href="${escapeHtml(link)}">${escapeHtml(t("linkLabel"))}</a></p>`;
  const self = ctx.email && ctx.email !== input.to ? ctx.email : null;
  const sender = offer.snapshot.supplier?.name;
  const sent = await sendEmail({
    kind: "offer",
    to: input.to,
    cc: input.ccSelf && self ? [self] : undefined,
    replyTo: ctx.email ?? offer.snapshot.supplier?.email ?? undefined,
    fromName: sender,
    subject: input.subject,
    text,
    html,
    attachments: [{ filename: offerFileName(offer), content: Buffer.from(bytes).toString("base64") }],
  });
  if (!sent.ok) {
    console.error("offer e-mail failed", sent.error);
    throw new OfferError("sendFailed");
  }

  const { data, error } = await ctx.supabase.rpc("offer_mark_sent", {
    _offer: offer.id,
    _token_hash: offerTokenHashOf(offer.id),
  });
  if (error) throw error;
  await track("offer_sent", {
    version: Math.min(offer.version, 1000),
    again,
    cc_self: Boolean(input.ccSelf && self),
    via: input.via,
  });
  return toOfferRow(data as unknown as Record<string, unknown>);
}

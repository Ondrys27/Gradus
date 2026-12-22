import "server-only";
import { getTranslations } from "next-intl/server";
import { supabaseUrl } from "@/lib/supabase/env";
import { instantToZonedParts, type FormatSettings } from "@/lib/format";
import { buildOfferDocument, type OfferDocText, type OfferDocument } from "../document/model";
import { renderOfferPdf } from "../document/pdf-render";
import { OfferError } from "../errors";
import type { OfferRow } from "../types";

/** A logo is small; anything bigger is not drawn. */
const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_TIMEOUT_MS = 5000;

/**
 * The company logo as data for the PDF. Only a picture from the app's own
 * public avatars bucket (where the company logo lives) is fetched, never an
 * address from elsewhere; a slow or failed fetch just leaves the logo out.
 */
export async function logoData(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  let base: string;
  try {
    base = `${supabaseUrl().replace(/\/+$/, "")}/storage/v1/object/public/avatars/`;
  } catch {
    return null;
  }
  if (!url.startsWith(base)) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(LOGO_TIMEOUT_MS), cache: "no-store" });
    if (!response.ok) return null;
    const type = response.headers.get("content-type")?.split(";")[0]?.trim();
    if (type !== "image/png" && type !== "image/jpeg") return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > LOGO_MAX_BYTES) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch {
    return null;
  }
}

/** The document of an offer as it is stored (the client's choice of optional items included). */
export async function offerDocument(
  offer: OfferRow,
  settings: FormatSettings,
  logo: string | null,
): Promise<OfferDocument> {
  const t = await getTranslations({ locale: offer.locale, namespace: "offers.document" });
  const text: OfferDocText = (key, values) => t(key as never, values as never);
  return buildOfferDocument(
    {
      number: offer.number,
      version: offer.version,
      title: offer.title,
      createdOn: instantToZonedParts(new Date(offer.sent_at ?? offer.created_at), settings.timeZone).date,
      validUntil: offer.valid_until,
      currency: offer.currency,
      locale: offer.locale,
      customer: offer.customer,
      items: offer.items,
      vatMode: offer.vat_mode,
      discount:
        offer.discount_kind && offer.discount_value !== null
          ? { type: offer.discount_kind, value: offer.discount_value }
          : null,
      snapshot: offer.snapshot,
      logo,
    },
    text,
    settings,
  );
}

export async function renderOffer(offer: OfferRow, settings: FormatSettings): Promise<Uint8Array> {
  try {
    const logo = await logoData(offer.snapshot.logo_url);
    return await renderOfferPdf(await offerDocument(offer, settings, logo));
  } catch (error) {
    console.error("offer pdf render failed", error instanceof Error ? error.name : "unknown");
    throw new OfferError("pdfFailed");
  }
}

export function offerFileName(offer: Pick<OfferRow, "number" | "version">): string {
  const base = (offer.number ?? "offer").replace(/[^A-Za-z0-9-]/g, "_");
  return `${base}${offer.version > 1 ? `-v${offer.version}` : ""}.pdf`;
}

import type { DocPair, DocParty } from "@/features/invoices/document/model";
import { countryName, formatCalendarDate, formatNumber, type FormatSettings } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { groupSubtotals } from "../logic";
import { computeOfferTotals, itemCounts, offerLine } from "../totals";
import type { OfferDiscount, OfferLine, OfferSnapshot, OfferVatMode } from "../types";
import type { InvoiceParty } from "@/features/invoices/types";

/**
 * Everything printed on an offer, already worded and formatted, so the one
 * template only lays it out. Built the same way for the PDF on the server,
 * the preview in the editor and the client's page. No AI: fixed texts under
 * `offers.document` and the company's own texts from the offer settings.
 */

export type OfferDocText = (key: string, values?: Record<string, string | number>) => string;

export type OfferDocRow =
  | { kind: "group"; key: string; name: string; subtotal: string | null }
  | {
      kind: "item";
      key: string;
      /** The item's own id (the client ticks optional items by it). */
      id: string;
      name: string;
      description: string | null;
      code: string | null;
      quantity: string;
      unitPrice: string;
      discount: string | null;
      vatRate: string | null;
      total: string;
      optional: boolean;
      /** Counted in the totals (an optional item only when ticked). */
      included: boolean;
    };

export type OfferDocument = {
  accent: string;
  fileTitle: string;
  author: string;
  title: string;
  numberLabel: string;
  number: string;
  /** "version 2" under the number. */
  version: string | null;
  logo: string | null;
  supplier: DocParty;
  customer: DocParty;
  dates: DocPair[];
  subject: string | null;
  intro: string | null;
  closing: string | null;
  vatPayer: boolean;
  columns: {
    item: string;
    quantity: string;
    unitPrice: string;
    discount: string;
    vatRate: string;
    total: string;
  };
  showDiscount: boolean;
  optionalLabel: string;
  notIncluded: string;
  rows: OfferDocRow[];
  emptyItems: string | null;
  totals: DocPair[];
  grandTotal: DocPair;
  vatNote: string | null;
  signature: { heading: string; lines: string[] } | null;
  footer: string | null;
  pageLabel: (page: number, pages: number) => string;
};

export type OfferDocumentInput = {
  number: string | null;
  version: number;
  title: string;
  createdOn: string;
  validUntil: string | null;
  currency: string;
  locale: string;
  customer: InvoiceParty;
  items: OfferLine[];
  vatMode: OfferVatMode;
  discount: OfferDiscount | null;
  snapshot: OfferSnapshot;
  /** The logo as the medium can load it (a URL in the browser, data in the PDF); null = none. */
  logo: string | null;
};

const DEFAULT_ACCENT = "#3B5BDB";

function partyLines(party: InvoiceParty, locale: string, own: string | undefined): string[] {
  const town = [party.postal_code, party.city].filter(Boolean).join(" ");
  const lines = [party.street, town].filter((line): line is string => Boolean(line));
  if (party.country && party.country !== own) lines.push(countryName(party.country, locale));
  return lines;
}

function places(value: number, max: number): number {
  for (let decimals = 0; decimals < max; decimals += 1) {
    if (Math.abs(value * 10 ** decimals - Math.round(value * 10 ** decimals)) < 1e-9) return decimals;
  }
  return max;
}

export function buildOfferDocument(
  input: OfferDocumentInput,
  t: OfferDocText,
  settings: FormatSettings,
): OfferDocument {
  const money = (value: number) =>
    formatNumber(value, { style: "currency", currency: input.currency, decimals: 2 }, settings);
  const percent = (value: number) => `${formatNumber(value, { decimals: places(value, 2) }, settings)} %`;
  const date = (value: string | null) => (value ? formatCalendarDate(value, settings) : "—");

  const supplier = input.snapshot.supplier ?? {};
  const ownCountry = supplier.country;
  const vatPayer = input.vatMode === "vat";
  const number = input.number ?? t("draftNumber");
  const totals = computeOfferTotals(
    input.items,
    input.vatMode,
    input.discount?.type ?? null,
    input.discount?.value ?? null,
  );
  const sums = groupSubtotals(input.items);
  const hasGroups = input.items.some((line) => line.kind === "group");

  const ids = (party: InvoiceParty): DocPair[] => {
    const out: DocPair[] = [];
    if (party.company_reg_no) out.push({ label: t("companyRegNo"), value: party.company_reg_no });
    if (party.vat_no) out.push({ label: t("vatNo"), value: party.vat_no });
    return out;
  };

  const rows: OfferDocRow[] = input.items.map((line) => {
    if (line.kind === "group") {
      const sum = sums.get(line.id);
      return {
        kind: "group",
        key: line.id,
        name: line.name || "—",
        subtotal: hasGroups && sum !== undefined ? money(sum) : null,
      };
    }
    const { net } = offerLine(line);
    const discount = line.discount
      ? line.discount.type === "percent"
        ? `−${percent(line.discount.value)}`
        : `−${money(line.discount.value)}`
      : null;
    return {
      kind: "item",
      key: line.id,
      id: line.id,
      name: line.name || "—",
      description: line.description,
      code: line.source?.code ?? null,
      quantity: [formatNumber(line.quantity, { decimals: places(line.quantity, 3) }, settings), line.unit]
        .filter(Boolean)
        .join(" "),
      unitPrice: money(line.unit_price),
      discount,
      vatRate: vatPayer ? percent(line.vat_rate) : null,
      total: money(net),
      optional: line.optional,
      included: itemCounts(line),
    };
  });

  const totalRows: DocPair[] = [];
  if (totals.discount > 0) {
    totalRows.push({ label: t("itemsTotal"), value: money(totals.itemsTotal) });
    totalRows.push({
      label:
        input.discount?.type === "percent"
          ? t("discountPercent", { percent: percent(input.discount.value) })
          : t("discount"),
      value: `−${money(totals.discount)}`,
    });
  }
  if (vatPayer) {
    totalRows.push({ label: t("subtotal"), value: money(totals.subtotal) });
    for (const line of totals.vatLines) {
      if (line.rate > 0) totalRows.push({ label: t("vatAt", { rate: percent(line.rate) }), value: money(line.vat) });
    }
  }

  const signature = input.snapshot.signature ?? {};
  const signatureLines = [
    signature.name,
    signature.title,
    signature.phone ? formatPhone(signature.phone, ownCountry) : undefined,
  ].filter((line): line is string => Boolean(line));

  return {
    accent: input.snapshot.accent ?? DEFAULT_ACCENT,
    fileTitle: `${t("title")} ${number}`,
    author: supplier.name ?? "",
    title: t("title"),
    numberLabel: t("number"),
    number,
    version: input.version > 1 ? t("version", { version: input.version }) : null,
    logo: input.logo,
    supplier: {
      heading: t("supplier"),
      name: supplier.name ?? "",
      lines: partyLines(supplier, input.locale, ownCountry),
      ids: ids(supplier),
      contact: [supplier.email, supplier.phone ? formatPhone(supplier.phone, ownCountry) : null].filter(
        (line): line is string => Boolean(line),
      ),
    },
    customer: {
      heading: t("customer"),
      name: input.customer.name || t("noCustomer"),
      lines: partyLines(input.customer, input.locale, ownCountry),
      ids: ids(input.customer),
      contact: input.customer.email ? [input.customer.email] : [],
    },
    dates: [
      { label: t("createdOn"), value: date(input.createdOn) },
      { label: t("validUntil"), value: date(input.validUntil) },
    ],
    subject: input.title.trim() || null,
    intro: input.snapshot.intro ?? null,
    closing: input.snapshot.closing ?? null,
    vatPayer,
    columns: {
      item: t("columnItem"),
      quantity: t("columnQuantity"),
      unitPrice: t("columnUnitPrice"),
      discount: t("columnDiscount"),
      vatRate: t("columnVat"),
      total: vatPayer ? t("columnTotalNet") : t("columnTotal"),
    },
    showDiscount: input.items.some((line) => line.kind === "item" && line.discount !== null),
    optionalLabel: t("optional"),
    notIncluded: t("notIncluded"),
    rows,
    emptyItems: rows.some((row) => row.kind === "item") ? null : t("noItems"),
    totals: totalRows,
    grandTotal: { label: vatPayer ? t("totalWithVat") : t("total"), value: money(totals.total) },
    vatNote: !vatPayer && supplier.vat_payer === false ? t("notVatPayer") : null,
    signature: signatureLines.length ? { heading: t("signature"), lines: signatureLines } : null,
    footer: input.snapshot.footer ?? null,
    pageLabel: (page, pages) => t("page", { page, pages }),
  };
}

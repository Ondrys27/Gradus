import { describe, expect, it } from "vitest";
import { computeInvoiceTotals } from "@/features/invoices/totals";
import {
  cleanLines,
  customerFromContact,
  groupSubtotals,
  itemFromPriceItem,
  offerAwaitsDecision,
  offerDisplayStatus,
  offerEmailTemplate,
  offerNumberLabel,
  offerToInvoiceItems,
  priceChanged,
} from "./logic";
import { computeOfferTotals } from "./totals";
import type { OfferItem, OfferLine } from "./types";

const item = (patch: Partial<OfferItem> = {}): OfferItem => ({
  id: patch.id ?? "i",
  kind: "item",
  name: "Item",
  description: null,
  quantity: 1,
  unit: "ks",
  unit_price: 100,
  vat_rate: 21,
  discount: null,
  optional: false,
  selected: false,
  source: null,
  ...patch,
});

describe("the status a person sees", () => {
  const today = "2026-12-21";
  it("keeps what is stored", () => {
    for (const status of ["draft", "sent", "viewed", "accepted", "declined"] as const) {
      expect(offerDisplayStatus({ status, valid_until: "2026-12-31", superseded_by: null }, today)).toBe(status);
    }
  });

  it("works out expired after the last valid day, and superseded before that", () => {
    expect(offerDisplayStatus({ status: "sent", valid_until: "2026-12-21", superseded_by: null }, today)).toBe("sent");
    expect(offerDisplayStatus({ status: "viewed", valid_until: "2026-12-20", superseded_by: null }, today)).toBe(
      "expired",
    );
    expect(offerDisplayStatus({ status: "sent", valid_until: "2026-12-20", superseded_by: "v2" }, today)).toBe(
      "superseded",
    );
    // A decision stays, whatever the validity says.
    expect(offerDisplayStatus({ status: "accepted", valid_until: "2026-01-01", superseded_by: "v2" }, today)).toBe(
      "accepted",
    );
  });

  it("waits for the client only while sent or viewed", () => {
    expect(offerAwaitsDecision({ status: "viewed", valid_until: null, superseded_by: null }, today)).toBe(true);
    expect(offerAwaitsDecision({ status: "draft", valid_until: null, superseded_by: null }, today)).toBe(false);
    expect(offerAwaitsDecision({ status: "sent", valid_until: "2026-12-01", superseded_by: null }, today)).toBe(false);
  });
});

describe("items from a price list", () => {
  const priced = {
    id: "p1",
    price_list_id: "l1",
    name: "Konzultace",
    description: "Hodina práce",
    unit: "hod",
    unit_price: 1234.5678,
    vat_rate: null,
    code: "K-1",
  };

  it("are copies with the price in cents and where they came from", () => {
    const line = itemFromPriceItem(priced, { vat: true, defaultRate: 21, quantity: 2 });
    expect(line).toMatchObject({
      kind: "item",
      name: "Konzultace",
      description: "Hodina práce",
      unit: "hod",
      quantity: 2,
      unit_price: 1234.57,
      vat_rate: 21,
      optional: false,
      source: { price_list_id: "l1", item_id: "p1", price: 1234.5678, code: "K-1" },
    });
    expect(itemFromPriceItem(priced, { vat: false, defaultRate: 21 }).vat_rate).toBe(0);
  });

  it("are marked when the price differs from the list's", () => {
    const line = itemFromPriceItem(priced, { vat: false, defaultRate: 0 });
    expect(priceChanged(line)).toBe(false);
    expect(priceChanged({ ...line, unit_price: 1000 })).toBe(true);
    expect(priceChanged(item())).toBe(false);
  });
});

describe("groups", () => {
  it("sum their counted items after the items' own discounts", () => {
    const lines: OfferLine[] = [
      item({ id: "loose", unit_price: 7 }),
      { id: "g1", kind: "group", name: "Etapa 1" },
      item({ id: "a", unit_price: 100, discount: { type: "percent", value: 10 } }),
      item({ id: "b", unit_price: 50, optional: true }),
      { id: "g2", kind: "group", name: "Etapa 2" },
      item({ id: "c", unit_price: 30, optional: true, selected: true }),
      { id: "g3", kind: "group", name: "Prázdná" },
    ];
    expect([...groupSubtotals(lines)]).toEqual([
      ["g1", 90],
      ["g2", 30],
      ["g3", 0],
    ]);
  });
});

describe("cleaning before saving", () => {
  it("drops empty rows and keeps the limits", () => {
    const cleaned = cleanLines([
      item({ id: "empty", name: "  ", unit_price: 0 }),
      item({ id: "a", name: " A ", unit: " ", quantity: 1.23456, unit_price: 10.555, discount: { type: "percent", value: 0 } }),
      { id: "g", kind: "group", name: " Etapa " },
      item({ id: "b", name: "B", selected: true }),
    ]);
    expect(cleaned.map((line) => line.id)).toEqual(["a", "g", "b"]);
    expect(cleaned[0]).toMatchObject({ name: "A", unit: "ks", quantity: 1.235, unit_price: 10.56, discount: null });
    expect(cleaned[1]).toEqual({ id: "g", kind: "group", name: "Etapa" });
    // Only an optional item can be ticked.
    expect(cleaned[2]).toMatchObject({ selected: false });
  });
});

describe("the client from a contact", () => {
  it("takes the company, else the person, and leaves out what is empty", () => {
    expect(
      customerFromContact({
        company_name: "Kavárna s.r.o.",
        first_name: "Jana",
        last_name: "Nová",
        company_reg_no: "12345678",
        email: "jana@example.com",
        city: "",
      }),
    ).toEqual({ name: "Kavárna s.r.o.", company_reg_no: "12345678", email: "jana@example.com" });
    expect(customerFromContact({ first_name: "Jana", last_name: "Nová" })).toEqual({ name: "Jana Nová" });
    expect(customerFromContact(null)).toEqual({});
  });
});

describe("an invoice from an offer", () => {
  const labels = {
    itemDiscount: (name: string) => `Sleva – ${name}`,
    offerDiscount: (rate: number | null) => (rate === null ? "Sleva" : `Sleva ${rate} %`),
  };

  it("comes to exactly the offer's amount, discounts and VAT included", () => {
    const offer = {
      vat_mode: "vat" as const,
      discount_kind: "amount" as const,
      discount_value: 123.45,
      items: [
        item({ id: "a", unit_price: 999.99, quantity: 3, discount: { type: "percent", value: 7.5 } }),
        item({ id: "b", unit_price: 333.33, vat_rate: 12, discount: { type: "amount", value: 10 } }),
        { id: "g", kind: "group", name: "Volitelné" } as OfferLine,
        item({ id: "c", unit_price: 500, optional: true }),
        item({ id: "d", unit_price: 80, vat_rate: 0, optional: true, selected: true }),
      ],
    };
    const lines = offerToInvoiceItems(offer, labels);
    expect(lines.map((line) => line.name)).toEqual([
      "Item",
      "Sleva – Item",
      "Item",
      "Sleva – Item",
      "Item",
      "Sleva 21 %",
      "Sleva 12 %",
      "Sleva 0 %",
    ]);
    const invoice = computeInvoiceTotals(lines, "vat", "EUR");
    const totals = computeOfferTotals(offer.items, "vat", "amount", 123.45);
    expect(invoice.subtotal).toBe(totals.subtotal);
    expect(invoice.vatTotal).toBe(totals.vatTotal);
    expect(invoice.total).toBe(totals.total);
  });

  it("without VAT: one discount line at rate 0", () => {
    const lines = offerToInvoiceItems(
      { vat_mode: "none", discount_kind: "percent", discount_value: 10, items: [item({ unit_price: 250 })] },
      labels,
    );
    expect(lines.map((line) => [line.name, line.unit_price, line.vat_rate])).toEqual([
      ["Item", 250, 0],
      ["Sleva", -25, 0],
    ]);
  });
});

describe("the e-mail and the number", () => {
  it("fills the template; without a number it says so", () => {
    const texts = (key: string, values: Record<string, string>) => `${key}:${Object.values(values).join("|")}`;
    expect(offerEmailTemplate({ number: "N-2026-0001", title: "Web", version: 1 }, "Firma", "Jan", texts)).toEqual({
      subject: "subject:N-2026-0001|Web|Firma|Jan",
      body: "body:N-2026-0001|Web|Firma|Jan",
    });
    expect(offerEmailTemplate({ number: null, title: "Web", version: 1 }, "Firma", "Jan", texts).subject).toMatch(
      /^subjectNoNumber:/,
    );
  });

  it("shows the version from the second one", () => {
    expect(offerNumberLabel({ number: "N-2026-0001", version: 1 }, "Koncept")).toBe("N-2026-0001");
    expect(offerNumberLabel({ number: "N-2026-0001", version: 2 }, "Koncept")).toBe("N-2026-0001 (v2)");
    expect(offerNumberLabel({ number: null, version: 1 }, "Koncept")).toBe("Koncept");
  });
});

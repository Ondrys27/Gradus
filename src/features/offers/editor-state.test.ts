import { describe, expect, it } from "vitest";
import { defaultRate, moveLine, toDraft, type EditorState } from "./editor-state";
import { offerDraftSchema } from "./schemas";
import { isOfferToken, offerTokenFor, offerTokenHash } from "./tokens";
import type { OfferLine } from "./types";

const lines: OfferLine[] = [
  { id: "a", kind: "group", name: "A" },
  { id: "b", kind: "group", name: "B" },
  { id: "c", kind: "group", name: "C" },
];

describe("the editor's state", () => {
  it("moves a line one place and stops at the ends", () => {
    expect(moveLine(lines, "b", -1).map((line) => line.id)).toEqual(["b", "a", "c"]);
    expect(moveLine(lines, "b", 1).map((line) => line.id)).toEqual(["a", "c", "b"]);
    expect(moveLine(lines, "a", -1).map((line) => line.id)).toEqual(["a", "b", "c"]);
    expect(moveLine(lines, "nope", 1).map((line) => line.id)).toEqual(["a", "b", "c"]);
  });

  it("turns what was typed into a draft the schema takes", () => {
    const state: EditorState = {
      title: "  Web  ",
      contactId: null,
      customer: {
        name: " Kavárna ",
        company_reg_no: "",
        vat_no: "",
        street: "",
        city: "Brno",
        postal_code: "",
        country: "cz",
        email: " Jana@Example.com ",
      },
      items: [{ id: "g", kind: "group", name: "Etapa 1" }],
      currency: "CZK",
      locale: "cs",
      discount: { type: "percent", value: 0 },
      validUntil: "2027-01-04",
    };
    const draft = offerDraftSchema.parse(toDraft(state));
    expect(draft).toMatchObject({
      title: "Web",
      customer: { name: "Kavárna", city: "Brno", country: "CZ", email: "jana@example.com", street: null },
      discount: null,
    });
  });

  it("gives a new item 21 % only for a Czech VAT payer", () => {
    expect(defaultRate(true, "CZ")).toBe(21);
    expect(defaultRate(true, "DE")).toBe(0);
    expect(defaultRate(false, "CZ")).toBe(0);
  });
});

describe("the link of the client's page", () => {
  it("is the same for one offer and key, different for another, and never guessable without the key", () => {
    const a = offerTokenFor("11111111-1111-4111-8111-111111111111", "key-a");
    expect(isOfferToken(a)).toBe(true);
    expect(offerTokenFor("11111111-1111-4111-8111-111111111111", "key-a")).toBe(a);
    expect(offerTokenFor("11111111-1111-4111-8111-111111111111", "key-b")).not.toBe(a);
    expect(offerTokenFor("22222222-2222-4222-8222-222222222222", "key-a")).not.toBe(a);
    expect(offerTokenHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(isOfferToken("short")).toBe(false);
    expect(isOfferToken(`${a}/../x`)).toBe(false);
    expect(() => offerTokenFor("x", "")).toThrow();
  });
});

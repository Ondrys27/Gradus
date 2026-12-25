import { describe, expect, it } from "vitest";
import { inviterName } from "@/lib/person-name";

describe("inviterName", () => {
  it("joins the company and the person, once", () => {
    expect(inviterName({ companyName: "Novák s.r.o.", ownerName: "Václav Novák" })).toBe("Novák s.r.o. · Václav Novák");
    expect(inviterName({ companyName: "Acme", ownerName: "Acme" })).toBe("Acme");
  });
  it("shows the @username the database falls back to", () => {
    expect(inviterName({ companyName: null, ownerName: "@vaclav" })).toBe("@vaclav");
  });
  it("is null when neither is known, so the caller says Someone", () => {
    expect(inviterName({ companyName: null, ownerName: null })).toBeNull();
  });
});

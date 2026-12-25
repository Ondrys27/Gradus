import { describe, expect, it } from "vitest";
import { personName, personOnly, usernameLabel } from "./person-name";

describe("personName", () => {
  it("prefers the display name", () => {
    expect(personName({ displayName: " Jana ", username: "jana", companyName: "Acme" })).toBe("Jana");
  });
  it("falls back to the @username", () => {
    expect(personName({ displayName: " ", username: "jana", companyName: "Acme" })).toBe("@jana");
    expect(personName({ displayName: null, username: "@jana" })).toBe("@jana");
  });
  it("then to the company name", () => {
    expect(personName({ displayName: null, username: "", companyName: "Acme" })).toBe("Acme");
  });
  it("is null when nothing is known", () => {
    expect(personName({})).toBeNull();
    expect(usernameLabel("  ")).toBeNull();
  });
  it("personOnly leaves the company out", () => {
    expect(personOnly({ displayName: null, username: "jana" })).toBe("@jana");
    expect(personOnly({ displayName: null, username: null })).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  canCreateSpace,
  createSpaceInput,
  SPACE_INTRO_KEY,
  spaceAccountEmail,
  takeSpaceIntro,
} from "./create-space";

const unlimited = { included_spaces: null, per_space: null };

describe("canCreateSpace (38.1: free for now, only the cap)", () => {
  it("lets an account add a company under the cap when the plan sets no number", () => {
    expect(canCreateSpace({ owned: 1, cap: 10, readOnly: false, plan: unlimited })).toEqual({ allowed: true });
    // A plan outside the catalog (beta) and a catalog version without the field: no catalog limit.
    expect(canCreateSpace({ owned: 9, cap: 10, readOnly: false, plan: null })).toEqual({ allowed: true });
    expect(canCreateSpace({ owned: 9, cap: 10, readOnly: false, plan: {} })).toEqual({ allowed: true });
  });

  it("stops at the administration's cap (the own space counts)", () => {
    expect(canCreateSpace({ owned: 10, cap: 10, readOnly: false, plan: unlimited })).toEqual({
      allowed: false,
      reason: "cap",
    });
  });

  it("nothing new in a read-only account", () => {
    expect(canCreateSpace({ owned: 1, cap: 10, readOnly: true, plan: unlimited })).toEqual({
      allowed: false,
      reason: "readOnly",
    });
  });

  it("asks the plan once it names a number (prepared for a later price)", () => {
    const plan = { included_spaces: 2, per_space: { EUR: 5 } };
    expect(canCreateSpace({ owned: 1, cap: 10, readOnly: false, plan })).toEqual({ allowed: true });
    expect(canCreateSpace({ owned: 2, cap: 10, readOnly: false, plan })).toEqual({
      allowed: false,
      reason: "plan",
      price: { EUR: 5 },
    });
    expect(
      canCreateSpace({ owned: 2, cap: 10, readOnly: false, plan: { included_spaces: 2, per_space: null } }),
    ).toEqual({ allowed: false, reason: "plan", price: null });
  });
});

describe("the dialog's input", () => {
  it("wants a name, a known currency and cs / en; the industry is optional", () => {
    expect(
      createSpaceInput.safeParse({ name: "  Swift  ", currency: "eur", locale: "cs" }).data,
    ).toEqual({ name: "Swift", industry: null, currency: "EUR", locale: "cs" });
    expect(createSpaceInput.safeParse({ name: " ", currency: "EUR", locale: "cs" }).success).toBe(false);
    expect(createSpaceInput.safeParse({ name: "X", currency: "XYZ", locale: "cs" }).success).toBe(false);
    expect(createSpaceInput.safeParse({ name: "X", currency: "EUR", locale: "de" }).success).toBe(false);
    expect(
      createSpaceInput.safeParse({ name: "X", currency: "EUR", locale: "en", industry: "agency" }).success,
    ).toBe(true);
    expect(
      createSpaceInput.safeParse({ name: "X", currency: "EUR", locale: "en", industry: "mining" }).success,
    ).toBe(false);
    expect(createSpaceInput.safeParse({ name: "x".repeat(81), currency: "EUR", locale: "en" }).success).toBe(false);
  });

  it("the technical account's address never reaches anybody", () => {
    expect(spaceAccountEmail("abc")).toBe("space-abc@spaces.gradus.local");
  });
});

describe("the introduction after the reload", () => {
  const storage = (value: string | null) => {
    let stored = value;
    return {
      getItem: () => stored,
      removeItem: () => {
        stored = null;
      },
      get value() {
        return stored;
      },
    };
  };

  it("shows once, only in the company it was made for", () => {
    const store = storage("space-1");
    expect(takeSpaceIntro(store, "space-1")).toBe(true);
    expect(store.value).toBeNull();
    expect(takeSpaceIntro(store, "space-1")).toBe(false);
    expect(takeSpaceIntro(storage("space-1"), "space-2")).toBe(false);
    expect(takeSpaceIntro(null, "space-1")).toBe(false);
    expect(SPACE_INTRO_KEY).toMatch(/^gradus\./);
  });
});

import { describe, expect, it } from "vitest";
import { dealSplit, type SplitEntry } from "./deal-split";

const OWNER = "owner";
const HONZA = "honza";
const entry = (worker_id: string, amount: number, extra: Partial<SplitEntry> = {}): SplitEntry => ({
  worker_id,
  amount,
  currency: "CZK",
  status: "approved",
  source_kind: "deal",
  ...extra,
});

describe("dealSplit", () => {
  it("splits a won deal between the people and the company", () => {
    const split = dealSplit([entry(HONZA, 5000), entry(OWNER, 10000), entry(HONZA, 500, { source_kind: "deal_event" })], {
      value: 50000,
      currency: "CZK",
    });
    expect(split).toEqual({
      currency: "CZK",
      value: 50000,
      shares: [
        { person: OWNER, amount: 10000, planned: false },
        { person: HONZA, amount: 5500, planned: false },
      ],
      rest: 34500,
      other: [],
    });
  });

  it("leaves out rejected rewards and bonuses, keeps planned ones marked", () => {
    const split = dealSplit(
      [
        entry(HONZA, 1000, { status: "rejected" }),
        entry(HONZA, 300, { source_kind: "bonus" }),
        entry(OWNER, 2000, { status: "planned" }),
      ],
      { value: 10000, currency: "CZK" },
    );
    expect(split?.shares).toEqual([{ person: OWNER, amount: 2000, planned: true }]);
    expect(split?.rest).toBe(8000);
  });

  it("counts a correction with its minus and never converts another currency", () => {
    const split = dealSplit(
      [entry(HONZA, 1000, { status: "paid" }), entry(HONZA, -1000), entry(OWNER, 40, { currency: "EUR" })],
      { value: 2000, currency: "CZK" },
    );
    expect(split?.shares).toEqual([]);
    expect(split?.rest).toBe(2000);
    expect(split?.other).toEqual([{ person: OWNER, amount: 40, currency: "EUR" }]);
  });

  it("is nothing without rewards", () => {
    expect(dealSplit([], { value: 1000, currency: "CZK" })).toBeNull();
    expect(dealSplit([entry(HONZA, 100, { status: "rejected" })], { value: 1000, currency: "CZK" })).toBeNull();
  });

  it("shows when the shares are more than the deal", () => {
    expect(dealSplit([entry(HONZA, 1500)], { value: 1000, currency: "CZK" })?.rest).toBe(-500);
    expect(dealSplit([entry(HONZA, 0.1), entry(HONZA, 0.2)], { value: null, currency: "CZK" })?.rest).toBe(-0.3);
  });
});

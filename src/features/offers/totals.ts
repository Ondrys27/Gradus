import type { OfferDiscount, OfferRow, OfferVatMode } from "./types";

/**
 * Offer totals, the same way the database computes them in `offer_totals()`
 * (Vitest compares the two on the real migrations):
 *
 * - a line is round(quantity × price) in cents, minus its discount (a percent
 *   of the line, rounded, or an amount up to the line);
 * - only items that are not optional, or optional and selected, count;
 * - lines are summed per VAT rate (one rate 0 without VAT);
 * - the offer's discount (a percent of the sum, rounded, or an amount up to
 *   the sum) is shared among the rates by their sums, rounded down, the rest
 *   to the rate with the largest sum (the higher rate on a tie);
 * - VAT = round((sum − its share) × rate / 100) per rate.
 *
 * Integers (BigInt) all the way, halves away from zero like Postgres
 * `round(numeric)`. An offer is not a tax document: no rounding of the total.
 */

const ZERO = BigInt(0);
const TWO = BigInt(2);
const HUNDRED = BigInt(100);
const THOUSAND = BigInt(1000);
const TEN_THOUSAND = BigInt(10000);

export type OfferVatLine = { rate: number; base: number; vat: number };

export type OfferTotals = {
  /** The counted lines after their own discounts. */
  itemsTotal: number;
  /** The discount of the whole offer. */
  discount: number;
  /** Without VAT after every discount. */
  subtotal: number;
  vatTotal: number;
  total: number;
  /** One line per VAT rate, highest rate first; empty without VAT. */
  vatLines: OfferVatLine[];
};

/** A number with at most `decimals` decimals as an integer of that scale. */
function scaled(value: number, decimals: number): bigint {
  const [whole, fraction = ""] = Math.abs(value).toFixed(decimals).split(".");
  const digits = BigInt(whole + fraction.padEnd(decimals, "0"));
  return value < 0 ? -digits : digits;
}

/** a / b rounded half away from zero (b > 0). */
function divRound(a: bigint, b: bigint): bigint {
  const negative = a < ZERO;
  const abs = negative ? -a : a;
  const result = (abs * TWO + b) / (TWO * b);
  return negative ? -result : result;
}

/** a / b rounded down (a ≥ 0, b > 0). */
function divFloor(a: bigint, b: bigint): bigint {
  return a / b;
}

function minBig(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

function maxBig(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

function toUnits(cents: bigint): number {
  const negative = cents < ZERO;
  const abs = negative ? -cents : cents;
  const text = `${abs / HUNDRED}.${String(abs % HUNDRED).padStart(2, "0")}`;
  return negative ? -Number(text) : Number(text);
}

type LineInput = {
  quantity: number;
  unit_price: number;
  discount?: OfferDiscount | null;
};

/** One line before its discount, in cents. */
function baseCents(item: Pick<LineInput, "quantity" | "unit_price">): bigint {
  return divRound(scaled(item.quantity, 3) * scaled(item.unit_price, 2), THOUSAND);
}

/** The discount of one line in cents (never more than the line). */
function lineDiscountCents(base: bigint, discount: OfferDiscount | null | undefined): bigint {
  if (!discount) return ZERO;
  if (discount.type === "percent") {
    const percent = minBig(maxBig(scaled(discount.value, 2), ZERO), scaled(100, 2));
    return divRound(base * percent, TEN_THOUSAND);
  }
  return minBig(maxBig(scaled(discount.value, 2), ZERO), base);
}

/** One line as the offer prints it: before and after its own discount. */
export function offerLine(item: LineInput): { base: number; discount: number; net: number } {
  const base = baseCents(item);
  const discount = lineDiscountCents(base, item.discount);
  return { base: toUnits(base), discount: toUnits(discount), net: toUnits(base - discount) };
}

type TotalsItem = {
  id?: string;
  name?: string;
  kind: "item" | "group";
  quantity?: number;
  unit_price?: number;
  vat_rate?: number;
  discount?: OfferDiscount | null;
  optional?: boolean;
  selected?: boolean;
};

/** Whether a row counts in the totals: an item, not optional or ticked. */
export function itemCounts(item: TotalsItem): boolean {
  return item.kind === "item" && (!item.optional || Boolean(item.selected));
}

export function computeOfferTotals(
  items: readonly TotalsItem[],
  vatMode: OfferVatMode,
  discountKind: OfferRow["discount_kind"],
  discountValue: number | null,
): OfferTotals {
  const rates: bigint[] = [];
  const nets: bigint[] = [];
  let n = ZERO;
  for (const item of items) {
    if (!itemCounts(item)) continue;
    const base = baseCents({ quantity: item.quantity ?? 0, unit_price: item.unit_price ?? 0 });
    const net = base - lineDiscountCents(base, item.discount);
    const rate = vatMode === "vat" ? scaled(item.vat_rate ?? 0, 2) : ZERO;
    const index = rates.findIndex((value) => value === rate);
    if (index < 0) {
      rates.push(rate);
      nets.push(net);
    } else nets[index] = nets[index]! + net;
    n += net;
  }

  let d = ZERO;
  const value = scaled(discountValue ?? 0, 2);
  if (discountKind === "percent") {
    d = divRound(n * minBig(maxBig(value, ZERO), scaled(100, 2)), TEN_THOUSAND);
  } else if (discountKind === "amount") {
    d = minBig(maxBig(value, ZERO), n);
  }

  let last = -1;
  for (let i = 0; i < rates.length; i += 1) {
    if (
      last < 0 ||
      nets[i]! > nets[last]! ||
      (nets[i] === nets[last] && rates[i]! > rates[last]!)
    ) {
      last = i;
    }
  }
  let shared = ZERO;
  for (let i = 0; i < rates.length; i += 1) {
    if (i === last) continue;
    const share = n > ZERO ? divFloor(d * nets[i]!, n) : ZERO;
    shared += share;
    nets[i] = nets[i]! - share;
  }
  if (last >= 0) nets[last] = nets[last]! - (d - shared);

  let vatTotal = ZERO;
  const vatLines: OfferVatLine[] = [];
  for (let i = 0; i < rates.length; i += 1) {
    // base (cents) × rate (hundredths of a percent) / 10 000 = cents of VAT.
    const vat = divRound(nets[i]! * rates[i]!, TEN_THOUSAND);
    vatTotal += vat;
    if (vatMode === "vat") {
      vatLines.push({ rate: Number(rates[i]) / 100, base: toUnits(nets[i]!), vat: toUnits(vat) });
    }
  }
  vatLines.sort((a, b) => b.rate - a.rate);

  return {
    itemsTotal: toUnits(n),
    discount: toUnits(d),
    subtotal: toUnits(n - d),
    vatTotal: toUnits(vatTotal),
    total: toUnits(n - d + vatTotal),
    vatLines,
  };
}

/** The share of the offer's discount per VAT rate (in units), for turning an offer into an invoice. */
export function discountShares(
  items: readonly TotalsItem[],
  vatMode: OfferVatMode,
  discountKind: OfferRow["discount_kind"],
  discountValue: number | null,
): { rate: number; amount: number }[] {
  const totals = computeOfferTotals(items, vatMode, discountKind, discountValue);
  if (totals.discount <= 0) return [];
  const before = computeOfferTotals(items, vatMode, null, null);
  return before.vatLines.length
    ? before.vatLines
        .map((line) => {
          const after = totals.vatLines.find((other) => other.rate === line.rate);
          return {
            rate: line.rate,
            amount: toUnits(scaled(line.base, 2) - scaled(after?.base ?? 0, 2)),
          };
        })
        .filter((share) => share.amount !== 0)
    : [{ rate: 0, amount: totals.discount }];
}

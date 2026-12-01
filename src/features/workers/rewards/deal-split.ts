import type { EntryStatus } from "./types";

/**
 * "Who gets what of a deal" (32.3): the rewards a deal pays (its own price,
 * the rules of a won or lost deal, of a move between stages) per person, the
 * owner among them when the owner has a plan, and what stays with the
 * company. Rejected rewards and bonuses do not count; a planned one (the deal
 * is still open) does, marked as planned; a correction of a paid reward
 * counts with its minus. Only the deal's currency is subtracted from its
 * value; a reward in another currency is listed apart, never converted.
 */

export type SplitEntry = {
  worker_id: string;
  amount: number;
  currency: string;
  status: EntryStatus;
  source_kind: string;
};

export type SplitShare = { person: string; amount: number; planned: boolean };

export type DealSplit = {
  currency: string;
  value: number;
  /** In the deal's currency, the largest first. */
  shares: SplitShare[];
  /** What stays with the company: the value without the shares (below zero when they are more). */
  rest: number;
  /** Rewards in another currency than the deal's, per person and currency. */
  other: { person: string; amount: number; currency: string }[];
};

const cents = (value: number) => Math.round(value * 100) / 100;

export function dealSplit(
  entries: readonly SplitEntry[],
  deal: { value: number | null; currency: string },
): DealSplit | null {
  const counted = entries.filter((entry) => entry.status !== "rejected" && entry.source_kind !== "bonus");
  if (counted.length === 0) return null;
  const same = new Map<string, { amount: number; planned: boolean }>();
  const other = new Map<string, { person: string; amount: number; currency: string }>();
  for (const entry of counted) {
    if (entry.currency === deal.currency) {
      const share = same.get(entry.worker_id) ?? { amount: 0, planned: true };
      share.amount += entry.amount;
      share.planned = share.planned && entry.status === "planned";
      same.set(entry.worker_id, share);
    } else {
      const key = `${entry.worker_id}:${entry.currency}`;
      const share = other.get(key) ?? { person: entry.worker_id, amount: 0, currency: entry.currency };
      share.amount += entry.amount;
      other.set(key, share);
    }
  }
  const shares = [...same.entries()]
    .map(([person, share]) => ({ person, amount: cents(share.amount), planned: share.planned }))
    .filter((share) => share.amount !== 0)
    .sort((a, b) => b.amount - a.amount || a.person.localeCompare(b.person));
  const value = cents(deal.value ?? 0);
  const given = shares.reduce((sum, share) => sum + share.amount, 0);
  const others = [...other.values()]
    .map((share) => ({ ...share, amount: cents(share.amount) }))
    .filter((share) => share.amount !== 0);
  if (shares.length === 0 && others.length === 0) return null;
  return { currency: deal.currency, value, shares, rest: cents(value - given), other: others };
}

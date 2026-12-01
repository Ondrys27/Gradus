import type { NavKey } from "./nav-items";
import { NAV_DEFAULT_ORDER } from "./nav-prefs";

const KNOWN = new Set<string>(NAV_DEFAULT_ORDER);

/** Section keys out of what a browser stored; anything else is dropped. */
export function parseNavKeys(raw: string | null): NavKey[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((entry): entry is NavKey => typeof entry === "string" && KNOWN.has(entry));
  } catch {
    return [];
  }
}

/**
 * The sections that are new: in the menu now, not among the ones shown
 * before. Nothing is new to a browser that has not drawn the menu yet.
 */
export function newlyGranted(known: readonly NavKey[] | null, current: readonly NavKey[]): NavKey[] {
  if (known === null) return [];
  return current.filter((key) => !known.includes(key));
}

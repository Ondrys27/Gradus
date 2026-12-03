import { isActivePath, navItems, workerOnlyItems, type NavKey } from "../nav-items";

/**
 * What the app reads ahead (35.1), without React: which section a menu
 * address is, what to warm and for how long, and the two sections a person
 * opens most (counted on this device), which are read ahead after the start.
 */

/** A thing to read ahead: a section of the menu, or one record's detail. */
export type WarmTarget =
  | { kind: "section"; key: NavKey }
  | { kind: "deal"; id: string }
  | { kind: "note"; id: string };

/** A warmer stays mounted this long; its data then lives on in the query cache. */
export const WARM_HOLD_MS = 20_000;
/** At most this many warmers at once (a pointer sweeping across the menu). */
export const WARM_MAX = 6;
/** The sections read ahead right after the start. */
export const STARTUP_SECTIONS = 2;
/** Visits older than this many counted ones fade, so habits can change. */
export const VISITS_CAP = 200;

const ALL = [...navItems, ...workerOnlyItems];

/** The menu section of an address, or null (settings, a detail outside the menu). */
export function sectionOfHref(href: string): NavKey | null {
  const end = href.search(/[?#]/);
  const path = end === -1 ? href : href.slice(0, end);
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  // The longest match wins: /app is every page's prefix, only the dashboard is /app itself.
  const found = ALL.filter((item) => isActivePath(clean, item.href)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0];
  return found?.key ?? null;
}

export function hrefOfSection(key: NavKey): string | null {
  return ALL.find((item) => item.key === key)?.href ?? null;
}

export function targetId(target: WarmTarget): string {
  return target.kind === "section" ? `section:${target.key}` : `${target.kind}:${target.id}`;
}

export type Visits = Partial<Record<NavKey, number>>;

/** One more visit; past the cap every count halves, so recent habits weigh more. */
export function addVisit(visits: Visits, key: NavKey): Visits {
  const next: Visits = { ...visits, [key]: (visits[key] ?? 0) + 1 };
  const total = Object.values(next).reduce((sum, count) => sum + (count ?? 0), 0);
  if (total <= VISITS_CAP) return next;
  return Object.fromEntries(
    Object.entries(next).map(([name, count]) => [name, Math.floor((count ?? 0) / 2)]),
  ) as Visits;
}

/** The most visited sections, the one on screen left out; ties keep the menu's order. */
export function topSections(visits: Visits, exclude: NavKey | null, count = STARTUP_SECTIONS): NavKey[] {
  const order = ALL.map((item) => item.key);
  return (Object.entries(visits) as [NavKey, number][])
    .filter(([key, visitsOf]) => key !== exclude && visitsOf > 0 && order.includes(key))
    .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
    .slice(0, count)
    .map(([key]) => key);
}

/** A stored count from localStorage, anything broken read as none. */
export function parseVisits(raw: string | null): Visits {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const known = new Set(ALL.map((item) => item.key as string));
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter(
        ([key, count]) => known.has(key) && typeof count === "number" && Number.isFinite(count) && count > 0,
      ),
    ) as Visits;
  } catch {
    return {};
  }
}

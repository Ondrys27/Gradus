import type { Json } from "@/types/database";
import type { NavItem, NavKey } from "./nav-items";

/**
 * The shape of the menu (30.9, 32.2) and what the person did to it.
 *
 * By default the sections stand in four groups with a small heading each,
 * ordered by how often a day touches them: Today (the dashboard, tasks, the
 * calendar), Sales (contacts, Cold Calling, the pipeline, the scheduler),
 * Business (milestones, notes, finance) and Company (the company, messages,
 * a worker's rewards). A worker sees the same groups with only the sections
 * the owner opened to them; a group with nothing in it is not drawn.
 *
 * Two ways to arrange it (`mode`, Settings → Appearance → Menu):
 *   - "groups": the four groups stay. The person may pin sections (top of the
 *     menu, first in the phone bar), hide sections (gone from the menu, the
 *     address still works and search still finds them), reorder sections
 *     within a group, reorder the groups and rename a group.
 *   - "custom": one flat list in the person's own order (`custom`), hidden
 *     sections left out; dividers with a name of their own ("Daily",
 *     "Sometimes") may stand anywhere in it, so the person makes their own
 *     groups when they want them and none when they do not.
 *
 * The choice is `user_settings.nav_prefs`, read and written through
 * `/api/nav-prefs`; `parseNavPrefs` is the only way in, so an unknown key or
 * a stale one never reaches the screen. The same shape is the default an
 * owner sets for a worker (32.1, `worker_nav_defaults`).
 */

export const NAV_HOME_GROUPS = ["today", "sales", "business", "company"] as const;
export type NavHomeGroup = (typeof NAV_HOME_GROUPS)[number];

export const NAV_GROUP_KEYS = ["pinned", ...NAV_HOME_GROUPS] as const;
export type NavGroupKey = (typeof NAV_GROUP_KEYS)[number];

export const NAV_MODES = ["groups", "custom"] as const;
export type NavMode = (typeof NAV_MODES)[number];

/** The home of every section; "pinned" is never a home, it is where pins go. */
export const NAV_GROUP_OF: Record<NavKey, NavHomeGroup> = {
  dashboard: "today",
  tasks: "today",
  calendar: "today",
  contacts: "sales",
  coldCalling: "sales",
  pipeline: "sales",
  scheduler: "sales",
  milestones: "business",
  notes: "business",
  finance: "business",
  workers: "company",
  messages: "company",
  myRewards: "company",
};

/** The default order inside the groups, the same for everyone. */
export const NAV_DEFAULT_ORDER: readonly NavKey[] = [
  "dashboard",
  "tasks",
  "calendar",
  "contacts",
  "coldCalling",
  "pipeline",
  "scheduler",
  "milestones",
  "notes",
  "finance",
  "workers",
  "messages",
  "myRewards",
];

/** The dashboard is home; it can be neither hidden nor unpinned from the phone bar's first slot. */
export const NAV_ALWAYS: NavKey = "dashboard";

/** How many sections the phone bar holds before "More" (32.2: the first four visible). */
export const BOTTOM_BAR_SLOTS = 4;
/** How many sections may be pinned to the top of the menu. */
export const MAX_PINNED = 5;
/** How long the name of a group or a divider may be. */
export const MAX_GROUP_NAME = 24;
/** How many entries (sections and dividers) the custom list may hold. */
export const MAX_CUSTOM_ENTRIES = 40;

/**
 * A divider of the custom list, stored as one string among the section keys:
 * a bar and its name ("|Daily"). One array, one shape in the database.
 */
const DIVIDER_PREFIX = "|";
export type NavEntry = string;

export function isDivider(entry: NavEntry): boolean {
  return entry.startsWith(DIVIDER_PREFIX);
}

export function dividerLabel(entry: NavEntry): string {
  return isDivider(entry) ? entry.slice(DIVIDER_PREFIX.length) : "";
}

export function divider(label: string): NavEntry {
  return `${DIVIDER_PREFIX}${cleanName(label)}`;
}

export type NavPrefs = {
  /** How the menu is arranged: the four groups, or the person's own flat list. */
  mode: NavMode;
  /** Sections at the top of the menu (groups mode), in the person's order. */
  pinned: NavKey[];
  /** Sections taken out of the menu (never the dashboard); both modes. */
  hidden: NavKey[];
  /** The person's order of sections within their groups; a section not listed keeps its default place. */
  order: NavKey[];
  /** The person's order of the four groups; empty = the default. */
  groupOrder: NavHomeGroup[];
  /** Groups the person renamed. */
  groupNames: Partial<Record<NavHomeGroup, string>>;
  /** The custom list: section keys and dividers, in order; a section not listed comes last. */
  custom: NavEntry[];
};

export const EMPTY_NAV_PREFS: NavPrefs = {
  mode: "groups",
  pinned: [],
  hidden: [],
  order: [],
  groupOrder: [],
  groupNames: {},
  custom: [],
};

const KNOWN = new Set<string>(NAV_DEFAULT_ORDER);
const HOMES = new Set<string>(NAV_HOME_GROUPS);

function cleanName(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_GROUP_NAME) : "";
}

function keys(value: unknown): NavKey[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: NavKey[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !KNOWN.has(entry) || seen.has(entry)) continue;
    seen.add(entry);
    out.push(entry as NavKey);
  }
  return out;
}

function homes(value: unknown): NavHomeGroup[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: NavHomeGroup[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !HOMES.has(entry) || seen.has(entry)) continue;
    seen.add(entry);
    out.push(entry as NavHomeGroup);
  }
  return out;
}

function names(value: unknown): Partial<Record<NavHomeGroup, string>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Partial<Record<NavHomeGroup, string>> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!HOMES.has(key)) continue;
    const name = cleanName(raw);
    if (name) out[key as NavHomeGroup] = name;
  }
  return out;
}

function entries(value: unknown): NavEntry[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: NavEntry[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    if (isDivider(entry)) {
      const label = cleanName(dividerLabel(entry));
      if (label) out.push(divider(label));
    } else if (KNOWN.has(entry) && !seen.has(entry)) {
      seen.add(entry);
      out.push(entry);
    }
    if (out.length === MAX_CUSTOM_ENTRIES) break;
  }
  return out;
}

/** Whatever the database or an older browser kept, as valid preferences. */
export function parseNavPrefs(value: unknown): NavPrefs {
  if (!value || typeof value !== "object" || Array.isArray(value)) return EMPTY_NAV_PREFS;
  const raw = value as Record<string, unknown>;
  const pinned = keys(raw.pinned).slice(0, MAX_PINNED);
  const hidden = keys(raw.hidden).filter((key) => key !== NAV_ALWAYS);
  return {
    mode: raw.mode === "custom" ? "custom" : "groups",
    pinned,
    hidden,
    order: keys(raw.order),
    groupOrder: homes(raw.groupOrder),
    groupNames: names(raw.groupNames),
    custom: entries(raw.custom),
  };
}

/**
 * The preferences as stored: only what differs from the default, so a menu
 * arranged by groups alone (30.9) is written with the keys of 30.9 and reads
 * the same everywhere; the keys of 32.2 appear once they are used.
 */
export function compactNavPrefs(prefs: NavPrefs): { [key: string]: Json } {
  const out: { [key: string]: Json } = {};
  if (prefs.mode !== "groups") out.mode = prefs.mode;
  if (prefs.pinned.length) out.pinned = prefs.pinned;
  if (prefs.hidden.length) out.hidden = prefs.hidden;
  if (prefs.order.length) out.order = prefs.order;
  if (prefs.groupOrder.length) out.groupOrder = prefs.groupOrder;
  if (Object.keys(prefs.groupNames).length) out.groupNames = prefs.groupNames;
  if (prefs.custom.length) out.custom = prefs.custom;
  return out;
}

/** True when nothing differs from the default menu. */
export function isDefaultNavPrefs(prefs: NavPrefs): boolean {
  return (
    prefs.mode === "groups" &&
    prefs.pinned.length === 0 &&
    prefs.hidden.length === 0 &&
    prefs.order.length === 0 &&
    prefs.groupOrder.length === 0 &&
    Object.keys(prefs.groupNames).length === 0 &&
    prefs.custom.length === 0
  );
}

/** The order of a list of sections after the person's own order, defaults for the rest. */
export function sortByPrefs<T extends { key: NavKey }>(items: readonly T[], order: readonly NavKey[]): T[] {
  const rank = (key: NavKey) => {
    const own = order.indexOf(key);
    // Own ranks come first, then defaults after them, so a moved item never
    // jumps behind an untouched one that followed it by default; a section
    // that just arrived (a right newly granted) lands at the end of its group.
    return own >= 0 ? own : order.length + NAV_DEFAULT_ORDER.indexOf(key);
  };
  return [...items].sort((a, b) => rank(a.key) - rank(b.key));
}

/** The four groups in the person's order, the untouched ones after in the default order. */
export function homeGroupOrder(prefs: NavPrefs): NavHomeGroup[] {
  return [...prefs.groupOrder, ...NAV_HOME_GROUPS.filter((home) => !prefs.groupOrder.includes(home))];
}

/**
 * One group of the menu as drawn: the pinned sections (no heading), one of
 * the four homes (its heading is the translation of `home`, or `label` when
 * the person renamed it) or a segment of the custom list (`label` is the
 * divider's name; the first segment before any divider has none).
 */
export type NavGroup<T extends { key: NavKey }> = {
  key: string;
  home: NavHomeGroup | null;
  label: string | null;
  items: T[];
};

/**
 * The custom list of this account: the person's entries, sections they
 * cannot open dropped, sections not listed yet appended in the order of the
 * groups. Hidden sections are kept (the editor shows them); the menu drops
 * them itself. An empty list (the mode just chosen) starts from what the
 * grouped menu showed, flat.
 */
export function customEntries<T extends { key: NavKey }>(items: readonly T[], prefs: NavPrefs): NavEntry[] {
  const have = new Set(items.map((item) => item.key));
  const listed = prefs.custom.filter((entry) => isDivider(entry) || have.has(entry as NavKey));
  const placed = new Set(listed.filter((entry) => !isDivider(entry)));
  const rest = flattenNavGroups(groupNavItems(items, { ...prefs, mode: "groups", hidden: [] }))
    .map((item) => item.key)
    .filter((key) => !placed.has(key));
  return [...listed, ...rest];
}

/**
 * The menu as groups, hidden sections left out, empty groups dropped.
 * `items` is what the account may open at all (navItemsFor), so rights are
 * already applied; a pinned or hidden section the account cannot open is
 * ignored. Groups mode: pinned sections first (no heading), then the four
 * homes in the person's order. Custom mode: the list cut at its dividers.
 */
export function groupNavItems<T extends { key: NavKey }>(
  items: readonly T[],
  prefs: NavPrefs,
): NavGroup<T>[] {
  const hidden = new Set(prefs.hidden);
  const visible = items.filter((item) => !hidden.has(item.key));
  if (prefs.mode === "custom") {
    const byKey = new Map(visible.map((item) => [item.key, item]));
    const groups: NavGroup<T>[] = [];
    let current: NavGroup<T> = { key: "custom-0", home: null, label: null, items: [] };
    for (const entry of customEntries(items, prefs)) {
      if (isDivider(entry)) {
        if (current.items.length) groups.push(current);
        current = { key: `custom-${groups.length + 1}`, home: null, label: dividerLabel(entry), items: [] };
        continue;
      }
      const item = byKey.get(entry as NavKey);
      if (item) current.items.push(item);
    }
    if (current.items.length) groups.push(current);
    return groups;
  }
  const pinnedSet = new Set(prefs.pinned);
  const pinned = prefs.pinned
    .map((key) => visible.find((item) => item.key === key))
    .filter((item): item is T => item !== undefined);
  const groups: NavGroup<T>[] = pinned.length
    ? [{ key: "pinned", home: null, label: null, items: pinned }]
    : [];
  for (const home of homeGroupOrder(prefs)) {
    const members = sortByPrefs(
      visible.filter((item) => NAV_GROUP_OF[item.key] === home && !pinnedSet.has(item.key)),
      prefs.order,
    );
    if (members.length) {
      groups.push({ key: home, home, label: prefs.groupNames[home] ?? null, items: members });
    }
  }
  return groups;
}

/** The menu as one list, in the order the groups draw it. */
export function flattenNavGroups<T extends { key: NavKey }>(groups: readonly NavGroup<T>[]): T[] {
  return groups.flatMap((group) => group.items);
}

/**
 * The phone bar: the first sections of the menu, up to the slots, then
 * "More". Groups mode: the dashboard, the pinned sections, then the account's
 * defaults. Custom mode: the first visible sections of the person's list, in
 * their order. Hidden sections never.
 */
export function bottomBarKeys(
  defaults: readonly NavKey[],
  prefs: NavPrefs,
  available: readonly NavKey[],
): NavKey[] {
  const hidden = new Set(prefs.hidden);
  const can = new Set(available);
  const source =
    prefs.mode === "custom"
      ? customEntries(
          available.map((key) => ({ key })),
          prefs,
        ).filter((entry) => !isDivider(entry))
      : [NAV_ALWAYS, ...prefs.pinned, ...defaults];
  const out: NavKey[] = [];
  for (const key of source as NavKey[]) {
    if (!can.has(key) || hidden.has(key) || out.includes(key)) continue;
    out.push(key);
    if (out.length === BOTTOM_BAR_SLOTS) break;
  }
  return out;
}

/** All sections the account has, grouped the same way, hidden ones included: what Settings → Menu edits. */
export function navEditorGroups(items: readonly NavItem[], prefs: NavPrefs): NavGroup<NavItem>[] {
  return groupNavItems(items, { ...prefs, mode: "groups", hidden: [] });
}

/** Prefs in the other arrangement; the custom list starts from what the grouped menu showed. */
export function setNavMode(prefs: NavPrefs, mode: NavMode, items: readonly { key: NavKey }[]): NavPrefs {
  if (prefs.mode === mode) return prefs;
  if (mode === "custom" && prefs.custom.length === 0) {
    return { ...prefs, mode, custom: customEntries(items, prefs) };
  }
  return { ...prefs, mode };
}

/** Prefs with a section pinned or unpinned; pinning past the limit does nothing. */
export function togglePinned(prefs: NavPrefs, key: NavKey): NavPrefs {
  if (prefs.pinned.includes(key)) {
    return { ...prefs, pinned: prefs.pinned.filter((entry) => entry !== key) };
  }
  if (prefs.pinned.length >= MAX_PINNED) return prefs;
  return { ...prefs, pinned: [...prefs.pinned, key], hidden: prefs.hidden.filter((entry) => entry !== key) };
}

/** Prefs with a section hidden or shown again; the dashboard stays. */
export function toggleHidden(prefs: NavPrefs, key: NavKey): NavPrefs {
  if (key === NAV_ALWAYS) return prefs;
  if (prefs.hidden.includes(key)) {
    return { ...prefs, hidden: prefs.hidden.filter((entry) => entry !== key) };
  }
  return {
    ...prefs,
    hidden: [...prefs.hidden, key],
    pinned: prefs.pinned.filter((entry) => entry !== key),
  };
}

/** A list with one entry moved from one place to another. */
export function arrayMove<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return [...list];
  const out = [...list];
  const [moved] = out.splice(from, 1);
  out.splice(to, 0, moved!);
  return out;
}

/**
 * Prefs with the sections of one group (or the pinned ones) in a new order
 * (`neighbours` as the person now sees them). The whole group's order is
 * written, so the result is exactly what they dragged.
 */
export function reorderInGroup(prefs: NavPrefs, neighbours: readonly NavKey[]): NavPrefs {
  if (neighbours.length && neighbours.every((key) => prefs.pinned.includes(key))) {
    return { ...prefs, pinned: [...neighbours] };
  }
  const others = prefs.order.filter((entry) => !neighbours.includes(entry));
  return { ...prefs, order: [...others, ...neighbours] };
}

/**
 * Prefs with a section moved one place up or down among its neighbours
 * (the sections of its group, or the pinned ones).
 */
export function moveNavItem(
  prefs: NavPrefs,
  neighbours: readonly NavKey[],
  key: NavKey,
  direction: -1 | 1,
): NavPrefs {
  const index = neighbours.indexOf(key);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= neighbours.length) return prefs;
  return reorderInGroup(prefs, arrayMove(neighbours, index, target));
}

/** Prefs with one of the four groups moved up or down. */
export function moveGroup(prefs: NavPrefs, home: NavHomeGroup, direction: -1 | 1): NavPrefs {
  const current = homeGroupOrder(prefs);
  const index = current.indexOf(home);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= current.length) return prefs;
  return { ...prefs, groupOrder: arrayMove(current, index, target) };
}

/** Prefs with a group renamed; an empty name brings its own back. */
export function renameGroup(prefs: NavPrefs, home: NavHomeGroup, name: string): NavPrefs {
  const clean = cleanName(name);
  const groupNames = { ...prefs.groupNames };
  if (clean) groupNames[home] = clean;
  else delete groupNames[home];
  return { ...prefs, groupNames };
}

/** Prefs with the custom list replaced; the hidden set is untouched. */
export function setCustomEntries(prefs: NavPrefs, next: readonly NavEntry[]): NavPrefs {
  return { ...prefs, mode: "custom", custom: entries(next) };
}

/** Prefs with a new divider at `index` of the custom list (the end by default). */
export function addDivider(
  prefs: NavPrefs,
  items: readonly { key: NavKey }[],
  label: string,
  index?: number,
): NavPrefs {
  const list = customEntries(items, prefs);
  const at = index === undefined ? list.length : Math.max(0, Math.min(index, list.length));
  list.splice(at, 0, divider(label));
  return setCustomEntries(prefs, list);
}

/** Prefs with the divider at `index` renamed; an empty name removes it. */
export function renameDivider(
  prefs: NavPrefs,
  items: readonly { key: NavKey }[],
  index: number,
  label: string,
): NavPrefs {
  const list = customEntries(items, prefs);
  if (!isDivider(list[index] ?? "")) return prefs;
  const clean = cleanName(label);
  if (clean) list[index] = divider(clean);
  else list.splice(index, 1);
  return setCustomEntries(prefs, list);
}

/** Prefs without the divider at `index`; its sections join the segment above. */
export function removeDivider(prefs: NavPrefs, items: readonly { key: NavKey }[], index: number): NavPrefs {
  const list = customEntries(items, prefs);
  if (!isDivider(list[index] ?? "")) return prefs;
  list.splice(index, 1);
  return setCustomEntries(prefs, list);
}

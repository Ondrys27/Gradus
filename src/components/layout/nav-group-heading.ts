import type { NavKey } from "./nav-items";
import type { NavGroup } from "./nav-prefs";

/**
 * The heading over a group of the menu: the person's own name for it, else
 * the translation of one of the four homes; none over the pinned sections or
 * over the first segment of a custom list before any divider.
 */
export function navGroupHeading<T extends { key: NavKey }>(
  group: NavGroup<T>,
  t: (key: string) => string,
): string | null {
  if (group.label) return group.label;
  return group.home ? t(`groups.${group.home}`) : null;
}

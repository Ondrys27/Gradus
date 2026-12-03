/**
 * Where a section was left (35.1): coming back to it through the menu puts
 * the page where it was, as long as the visit was recent (the router and the
 * query cache still hold the page, so it comes back the same). Back and
 * forward in the browser restore the place themselves.
 */
export type ScrollMark = { y: number; at: number };

/** Longer away and the section starts at the top again. */
export const SCROLL_MEMORY_MS = 30 * 60_000;
/** How long after arriving the page may still be moved there (the content grows into place). */
export const SCROLL_RESTORE_WINDOW_MS = 1_000;

/** The key of a page: its path without the query, so a tab in the address does not count. */
export function scrollKeyOf(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/** The place to go back to, or null (never left, at the top, too long ago). */
export function restoreTarget(mark: ScrollMark | undefined, now: number): number | null {
  if (!mark || mark.y < 1) return null;
  if (now - mark.at > SCROLL_MEMORY_MS) return null;
  return Math.round(mark.y);
}

/**
 * Picking rows of the contact table (36.1): a box per row, Shift + click for
 * everything between the last click and this one, a box in the header for
 * the rows shown, and "select all N by the filter" for the rows not loaded
 * yet (their ids are read when an action runs). Pure: Vitest.
 */

export type Selection = {
  ids: ReadonlySet<string>;
  /** The last row clicked without Shift: where a Shift range starts. */
  anchor: string | null;
  /** Every contact the filter finds, not only the loaded ones. */
  all: boolean;
};

export const EMPTY_SELECTION: Selection = { ids: new Set(), anchor: null, all: false };

/**
 * A click on a row's box. With Shift (and an anchor still shown) every row
 * between the two takes the new state of the clicked one.
 */
export function toggleRow(
  selection: Selection,
  shown: readonly string[],
  id: string,
  shift: boolean,
): Selection {
  const ids = new Set(selection.ids);
  const on = !ids.has(id);
  const from = selection.anchor ? shown.indexOf(selection.anchor) : -1;
  const to = shown.indexOf(id);
  if (shift && from >= 0 && to >= 0) {
    const [start, end] = from < to ? [from, to] : [to, from];
    for (const rowId of shown.slice(start, end + 1)) {
      if (on) ids.add(rowId);
      else ids.delete(rowId);
    }
  } else if (on) ids.add(id);
  else ids.delete(id);
  return { ids, anchor: id, all: false };
}

/** The header box: all rows shown, or none of them when all are ticked. */
export function toggleShown(selection: Selection, shown: readonly string[]): Selection {
  const every = shown.length > 0 && shown.every((id) => selection.ids.has(id));
  const ids = new Set(selection.ids);
  for (const id of shown) {
    if (every) ids.delete(id);
    else ids.add(id);
  }
  return { ids, anchor: selection.anchor, all: false };
}

export function headerState(selection: Selection, shown: readonly string[]): boolean | "mixed" {
  if (selection.all) return true;
  const ticked = shown.filter((id) => selection.ids.has(id)).length;
  if (ticked === 0) return false;
  return ticked === shown.length ? true : "mixed";
}

/** All N found by the filter. */
export function selectAllByFilter(selection: Selection): Selection {
  return { ...selection, all: true };
}

/** How many contacts an action would touch. */
export function selectionCount(selection: Selection, total: number | null): number {
  return selection.all ? (total ?? selection.ids.size) : selection.ids.size;
}

/** Offer "select all N" once every shown row is ticked and the filter finds more. */
export function offerAllByFilter(
  selection: Selection,
  shown: readonly string[],
  total: number | null,
): boolean {
  return (
    !selection.all &&
    total !== null &&
    total > shown.length &&
    shown.length > 0 &&
    shown.every((id) => selection.ids.has(id))
  );
}

export function isSelected(selection: Selection, id: string): boolean {
  return selection.all || selection.ids.has(id);
}

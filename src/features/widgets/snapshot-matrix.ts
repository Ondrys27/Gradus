/**
 * What the widget snapshots must cover (37: docs/widgety/). A widget is drawn
 * at every size it has, in an empty account, with a lot of data (long names,
 * big numbers), when its data fails, in a dark and a light theme and on a
 * desktop and a phone. `bun scripts/widgets-shots.ts app|admin` makes the
 * pictures and writes docs/widgety/<kind>.json (what was measured, what
 * overflowed); widgets-snapshots.test.ts fails when a widget, a size or a
 * combination is missing there, or when something overflowed.
 */
export type SnapshotState = "empty" | "data" | "many" | "error" | "worker";
export type SnapshotTheme = "dark" | "light";
export type SnapshotWidth = 1440 | 390;
export type SnapshotCombo = `${SnapshotState}-${SnapshotTheme}-${SnapshotWidth}`;

export const SNAPSHOT_SIZES = ["S", "M", "L", "XL"] as const;

/** The combinations every widget of the dashboard is checked in (a widget only a worker has: the two of the worker). */
export const APP_COMBOS: readonly SnapshotCombo[] = [
  "data-dark-1440",
  "data-light-390",
  "empty-dark-390",
  "empty-light-1440",
  "many-dark-390",
  "many-light-1440",
  "error-dark-1440",
  "error-light-390",
];
export const WORKER_COMBOS: readonly SnapshotCombo[] = ["worker-dark-390", "worker-light-1440"];

/** The administration's data is the whole product's, so an empty or a crowded state cannot be made: data and failure. */
export const ADMIN_COMBOS: readonly SnapshotCombo[] = [
  "data-dark-1440",
  "data-light-390",
  "error-dark-390",
  "error-light-1440",
];

export type SnapshotKind = "app" | "admin";

export function requiredCombos(kind: SnapshotKind, workerOnly: boolean): readonly SnapshotCombo[] {
  if (kind === "admin") return ADMIN_COMBOS;
  return workerOnly ? WORKER_COMBOS : APP_COMBOS;
}

export type SnapshotEntry = {
  combo: SnapshotCombo;
  /** What overflowed, was cut off or was too small, empty when the widget is fine. */
  issues: string[];
};
export type SnapshotReport = {
  generatedAt: string;
  /** widget key -> size -> what was measured. */
  widgets: Record<string, Partial<Record<(typeof SNAPSHOT_SIZES)[number], SnapshotEntry[]>>>;
  /** Pages that scrolled sideways, by combo and size. */
  pages: string[];
};

export const snapshotFile = (kind: SnapshotKind, combo: SnapshotCombo, size: string) =>
  `docs/widgety/${kind}/${combo}-${size}.png`;

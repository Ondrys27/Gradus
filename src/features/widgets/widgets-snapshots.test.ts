import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_WIDGETS } from "@/features/admin/dashboard/catalog";
import { WIDGETS } from "@/features/dashboard/widgets/catalog";
import {
  requiredCombos,
  snapshotFile,
  type SnapshotKind,
  type SnapshotReport,
} from "./snapshot-matrix";

/**
 * A new widget, a new size or a new state needs its pictures: run
 * `bun scripts/widgets-shots.ts app` (and `admin`) against the dev server,
 * look at docs/widgety/ and fix what overflows or is cut off.
 */
const ROOT = process.cwd();

function load(kind: SnapshotKind): SnapshotReport {
  const file = path.join(ROOT, "docs/widgety", `${kind}.json`);
  if (!existsSync(file)) throw new Error(`docs/widgety/${kind}.json is missing: run bun scripts/widgets-shots.ts ${kind}`);
  return JSON.parse(readFileSync(file, "utf8")) as SnapshotReport;
}

const KINDS: Array<{
  kind: SnapshotKind;
  widgets: ReadonlyArray<{ key: string; sizes: readonly string[]; requires?: object }>;
}> = [
  { kind: "app", widgets: WIDGETS },
  { kind: "admin", widgets: ADMIN_WIDGETS },
];

describe.each(KINDS)("widget snapshots ($kind)", ({ kind, widgets }) => {
  const report = load(kind);

  it("covers every widget, size and combination", () => {
    const missing: string[] = [];
    for (const widget of widgets) {
      const workerOnly = (widget.requires as { role?: string } | undefined)?.role === "worker";
      for (const size of widget.sizes) {
        const entries = report.widgets[widget.key]?.[size as "S"] ?? [];
        for (const combo of requiredCombos(kind, workerOnly)) {
          if (!entries.some((entry) => entry.combo === combo)) missing.push(`${widget.key} ${size} ${combo}`);
          else if (!existsSync(path.join(ROOT, snapshotFile(kind, combo, size))))
            missing.push(`${widget.key} ${size} ${combo} (picture)`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("has nothing overflowing, cut off or unreadable", () => {
    const problems: string[] = [];
    for (const [key, sizes] of Object.entries(report.widgets))
      for (const [size, entries] of Object.entries(sizes))
        for (const entry of entries ?? [])
          for (const issue of entry.issues) problems.push(`${key} ${size} ${entry.combo}: ${issue}`);
    expect(problems).toEqual([]);
    expect(report.pages).toEqual([]);
  });

  it("does not list widgets that no longer exist", () => {
    const known = new Set(widgets.map((widget) => widget.key));
    expect(Object.keys(report.widgets).filter((key) => !known.has(key))).toEqual([]);
  });
});

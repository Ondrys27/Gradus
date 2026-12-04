"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SEGMENT_VALUES } from "@/lib/analytics/metrics";
import { countryName, formatCalendarDate, formatNumber, weekdayShortName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toCsv } from "../access";
import type { TableData } from "../table";
import { dropOff } from "../cohorts";
import { ADMIN_FORMAT_SETTINGS, formatMetricValue } from "../format-metric";
import { heat } from "../numbers";
import type { BreakdownData, CohortRow, FieldsData, FunnelStep, HeatmapCell } from "../types";
import { AdminEmpty } from "./blocks";
import { downloadBlob } from "./export-image";
import { ExportFooter } from "./export-footer";
import { ChangeBadge } from "./metric-tile";

const SETTINGS = ADMIN_FORMAT_SETTINGS;

/** Teal of a given strength, from the theme token (no fixed colours). */
function tealAt(strength: number): string {
  return `color-mix(in oklab, var(--color-teal) ${Math.round(strength * 100)}%, transparent)`;
}

/** The CSV of rows, written to the audit first; false when it could not be. */
async function exportRows(
  id: string,
  header: readonly string[],
  rows: readonly (readonly (string | number | null)[])[],
): Promise<boolean> {
  try {
    const blob = new Blob([toCsv(header, rows)], { type: "text/csv;charset=utf-8" });
    // Imported lazily: a server action, pulled in only when the button is used.
    const { recordExport } = await import("../server/export-actions");
    const { ok } = await recordExport(`table.${id}.csv`);
    if (!ok) throw new Error("Audit refused the export");
    downloadBlob(blob, `${id.replace(/\./g, "-")}.csv`);
    return true;
  } catch (error) {
    console.error("[admin] export failed", error);
    return false;
  }
}

/** The CSV export of a block, in its footer. */
function CsvFooter({
  id,
  header,
  rows,
}: {
  id: string;
  header: readonly string[];
  rows: readonly (readonly (string | number | null)[])[];
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex justify-end">
      <ExportFooter
        kinds={["csv"]}
        failed={failed}
        onExport={async () => setFailed(!(await exportRows(id, header, rows)))}
      />
    </div>
  );
}

// --- Funnel ------------------------------------------------------------------------

/**
 * The activation funnel as bars that narrow step by step, with the share that
 * dropped off between steps and the median time it took.
 */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const t = useTranslations("admin.funnel");
  const tUnits = useTranslations("admin.units");
  if (steps.length === 0 || steps[0].users === 0) return <AdminEmpty />;

  return (
    <ol data-tutorial="admin-funnel" className="flex flex-col">
      {steps.map((step, index) => (
        <li key={step.key} className="flex flex-col">
          {index > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 py-1 text-xs text-ink-muted">
              <span className="font-medium text-pink tabular-nums">
                {t("dropOff", {
                  value: formatNumber(
                    dropOff(step) / 100,
                    { style: "percent", decimals: 1 },
                    SETTINGS,
                  ),
                })}
              </span>
              {step.medianHoursFromPrevious !== null && (
                <span className="tabular-nums">
                  {t("median", {
                    value: formatMetricValue(step.medianHoursFromPrevious, "hours", tUnits),
                  })}
                </span>
              )}
            </div>
          )}
          <div className="grid grid-cols-[minmax(7rem,11rem)_1fr] items-center gap-3 sm:grid-cols-[13rem_1fr]">
            <span className="text-sm text-ink-soft">{t(`steps.${step.key}`)}</span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex h-9 items-center justify-center">
                <div
                  className="flex h-full min-w-12 items-center justify-center rounded-lg border border-teal/50 px-2 text-xs font-semibold text-ink tabular-nums"
                  style={{
                    width: `${Math.max(2, step.pctOfStart)}%`,
                    background: tealAt(0.15 + 0.5 * (step.pctOfStart / 100)),
                  }}
                >
                  {formatNumber(step.users, {}, SETTINGS)}
                </div>
              </div>
              <div className="flex items-center justify-center gap-2 text-xs text-ink-muted tabular-nums">
                {formatMetricValue(step.pctOfStart, "percent", tUnits)}
                {index > 0 && (
                  <ChangeBadge current={step.pctOfStart} previous={step.previousPctOfStart} />
                )}
              </div>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

// --- Cohorts -----------------------------------------------------------------------

/** Week of sign-up × weeks after it; the stronger the teal, the more stayed active. */
export function CohortTable({ cohorts, weeks }: { cohorts: CohortRow[]; weeks: number }) {
  const t = useTranslations("admin.retention");
  if (cohorts.length === 0) return <AdminEmpty />;

  return (
    <div data-tutorial="admin-cohorts" className="overflow-x-auto">
      <table className="w-full min-w-[44rem] border-separate border-spacing-0.5 text-xs tabular-nums">
        <thead className="text-ink-muted">
          <tr>
            <th scope="col" className="px-2 py-1 text-left font-medium">
              {t("cohort")}
            </th>
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {t("size")}
            </th>
            {Array.from({ length: weeks + 1 }, (_, week) => (
              <th key={week} scope="col" className="px-1 py-1 text-center font-medium">
                {t("weekShort", { n: week })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((cohort) => (
            <tr key={cohort.week}>
              <th
                scope="row"
                className="px-2 py-1.5 text-left font-medium whitespace-nowrap text-ink-soft"
              >
                {formatCalendarDate(cohort.week, SETTINGS)}
              </th>
              <td className="px-2 py-1.5 text-right text-ink-soft">
                {formatNumber(cohort.size, {}, SETTINGS)}
              </td>
              {cohort.cells.map((pct, week) => {
                const strength = pct === null ? 0 : heat(pct, 100);
                return (
                  <td
                    key={week}
                    className={
                      pct === null
                        ? "rounded-md"
                        : strength > 0.6
                          ? "rounded-md px-1 py-1.5 text-center font-semibold text-canvas-deep"
                          : "rounded-md px-1 py-1.5 text-center text-ink"
                    }
                    style={pct === null ? undefined : { background: tealAt(strength) }}
                  >
                    {pct === null
                      ? null
                      : formatNumber(pct / 100, { style: "percent", decimals: 0 }, SETTINGS)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Usage heat map ----------------------------------------------------------------

/** When people work: ISO weekday × hour, teal by the number of actions. */
export function UsageHeatmap({ grid }: { grid: HeatmapCell[][] }) {
  const t = useTranslations("admin.retention");
  const locale = useLocale();
  const max = Math.max(0, ...grid.flat().map((cell) => cell.events));
  if (max === 0) return <AdminEmpty />;

  // `relative`: the cells' screen-reader text is positioned absolutely and would
  // otherwise anchor to the page, reach past the phone's edge and make Chrome
  // zoom the whole page out; against the scroller it is clipped with the table (31.2).
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[40rem] border-separate border-spacing-0.5 text-xs tabular-nums">
        <thead className="text-ink-muted">
          <tr>
            <th scope="col">
              <span className="sr-only">{t("day")}</span>
            </th>
            {Array.from({ length: 24 }, (_, hour) => (
              <th key={hour} scope="col" className="font-normal">
                {hour % 3 === 0 ? formatNumber(hour, {}, SETTINGS) : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, index) => {
            const day = weekdayShortName((index + 1) % 7, locale);
            return (
              <tr key={index}>
                <th scope="row" className="pr-2 text-left text-xs font-medium text-ink-soft">
                  {day}
                </th>
                {row.map((cell) => {
                  const text = t("heatCell", {
                    day,
                    hour: formatNumber(cell.hour, {}, SETTINGS),
                    events: formatNumber(cell.events, {}, SETTINGS),
                    users: formatNumber(cell.users, {}, SETTINGS),
                  });
                  return (
                    <td
                      key={cell.hour}
                      className="h-6 min-w-4 rounded-sm"
                      style={{
                        background: cell.events > 0 ? tealAt(heat(cell.events, max)) : undefined,
                      }}
                      title={text}
                    >
                      <span className="sr-only">{text}</span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
        <span>{t("less")}</span>
        {[0.15, 0.35, 0.55, 0.8, 1].map((strength) => (
          <span
            key={strength}
            aria-hidden
            className="size-3 rounded-sm"
            style={{ background: tealAt(strength) }}
          />
        ))}
        <span>{t("more")}</span>
      </div>
    </div>
  );
}

// --- Breakdowns --------------------------------------------------------------------

const SEGMENT_OF: Record<string, keyof typeof SEGMENT_VALUES> = {
  users_by_plan: "plan",
  users_by_role: "role",
  users_by_device: "device",
  users_by_locale: "locale",
};

/** One metric split into groups, as bars with their share and change. */
/** The name of one item of a breakdown metric (a plan, a country, a reason…), as the lists show it. */
export function useBreakdownLabel(): (metric: string, key: string) => string {
  const t = useTranslations();
  const locale = useLocale();
  return (metric, key) => {
    if (key === "none" || key === "null" || key === "") return t("admin.breakdown.none");
    if (key === "true") return t("admin.breakdown.yes");
    if (key === "false") return t("admin.breakdown.no");
    const segment = SEGMENT_OF[metric];
    if (segment && t.has(`admin.controls.segmentValues.${segment}.${key}`)) {
      return t(`admin.controls.segmentValues.${segment}.${key}`);
    }
    if (metric === "users_by_country") return countryName(key, locale);
    if (metric === "users_by_industry" && t.has(`onboarding.industry.industries.${key}.label`)) {
      return t(`onboarding.industry.industries.${key}.label`);
    }
    if (t.has(`admin.breakdown.values.${key}`)) return t(`admin.breakdown.values.${key}`);
    return key;
  };
}

export function BreakdownList({ data, max = 12 }: { data: BreakdownData; max?: number }) {
  const tUnits = useTranslations("admin.units");
  const breakdownLabel = useBreakdownLabel();
  const items = data.items.filter((item) => item.value !== null && item.value > 0).slice(0, max);
  if (items.length === 0) return <AdminEmpty />;
  const total = items.reduce((sum, item) => sum + (item.value ?? 0), 0);
  const top = Math.max(...items.map((item) => item.value ?? 0));
  const label = (key: string) => breakdownLabel(data.key, key);

  return (
    <div className="flex flex-col gap-2">
      <ul data-stagger="" className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-ink-soft">{label(item.key)}</span>
              <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                <span className="font-semibold text-ink">
                  {formatMetricValue(item.value, data.unit, tUnits)}
                </span>
                {data.unit !== "ratio" && data.unit !== "percent" && total > 0 && (
                  <span className="min-w-9 text-right text-xs text-ink-muted">
                    {formatNumber(
                      (item.value ?? 0) / total,
                      { style: "percent", decimals: 0 },
                      SETTINGS,
                    )}
                  </span>
                )}
                <ChangeBadge current={item.value} previous={item.previous} />
              </span>
            </div>
            <div className="h-1 rounded-full bg-line/40">
              <div
                className="h-full rounded-full bg-violet/80"
                style={{ width: `${top > 0 ? ((item.value ?? 0) / top) * 100 : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <CsvFooter
        id={`breakdown.${data.key}`}
        header={["key", "value"]}
        rows={items.map((item) => [item.key, item.value])}
      />
    </div>
  );
}

// --- Single-row functions ----------------------------------------------------------

export function FieldsGrid({ data }: { data: FieldsData }) {
  const t = useTranslations("admin.fields");
  const tUnits = useTranslations("admin.units");
  if (data.fields.every((field) => !field.value)) return <AdminEmpty />;
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {data.fields.map((field) => (
          <div key={field.name} className="flex min-w-0 flex-col gap-0.5">
            <dt className="line-clamp-2 text-xs break-words text-ink-muted">{t(field.name)}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-semibold text-ink tabular-nums">
                {formatMetricValue(field.value, field.unit, tUnits)}
              </span>
              <ChangeBadge current={field.value} previous={field.previous} />
            </dd>
          </div>
        ))}
      </dl>
      <CsvFooter
        id={`fields.${data.key}`}
        header={["name", "value"]}
        rows={data.fields.map((field) => [field.name, field.value])}
      />
    </div>
  );
}

// --- Generic rows table ------------------------------------------------------------

const PAGE_SIZE = 20;

type Sort = { column: number; direction: "asc" | "desc" } | null;

/** The raw value behind a cell, for sorting: the CSV value of the same column. */
function rawOf(table: TableData, row: TableData["rows"][number], column: number): string | number | null {
  const key = table.columns[column]?.key;
  const index = key ? table.csvHeader.indexOf(key) : -1;
  return index >= 0 ? row.csv[index] : row.cells[column];
}

function compare(a: string | number | null, b: string | number | null): number {
  if (a === null || a === "") return b === null || b === "" ? 0 : 1;
  if (b === null || b === "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Any table of rows the registry returns as-is (a top-10 list, a cost
 * breakdown, a cron job's last run…). The page builds it on the server with
 * `buildTable`, so only plain data crosses into this client component.
 * Numbers sit on the right, a click on a heading sorts, long tables page at
 * the bottom, and the export is in the footer, written to the audit first.
 */
export function DataTable({
  id,
  table,
  exportable = true,
  emptyHint,
}: {
  id: string;
  table: TableData;
  /** False hides the export (rows that name people, for an admin). */
  exportable?: boolean;
  /** What to do about an empty table, when it is not just "no data yet". */
  emptyHint?: string;
}) {
  const t = useTranslations("admin.table");
  const [sort, setSort] = useState<Sort>(null);
  const [page, setPage] = useState(0);
  const [failed, setFailed] = useState(false);

  const rows = useMemo(() => {
    if (!sort) return table.rows;
    const sorted = [...table.rows].sort((a, b) =>
      compare(rawOf(table, a, sort.column), rawOf(table, b, sort.column)),
    );
    return sort.direction === "desc" ? sorted.reverse() : sorted;
  }, [table, sort]);

  if (table.rows.length === 0) return <AdminEmpty hint={emptyHint} />;

  const pages = Math.ceil(rows.length / PAGE_SIZE);
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  function toggleSort(column: number) {
    setPage(0);
    setSort((previous) => {
      if (previous?.column !== column) {
        // Numbers start with the largest, text with A.
        return { column, direction: table.columns[column].align === "right" ? "desc" : "asc" };
      }
      return previous.direction === "asc"
        ? { column, direction: "desc" }
        : { column, direction: "asc" };
    });
  }

  return (
    <div data-tutorial="admin-table" className="flex flex-col gap-2">
      <div className="-mx-4 overflow-x-auto px-4 md:-mx-5 md:px-5">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="text-xs text-ink-muted">
            <tr className="border-b border-line">
              {table.columns.map((column, index) => {
                const active = sort?.column === index;
                const Icon = active
                  ? sort.direction === "asc"
                    ? ArrowUpIcon
                    : ArrowDownIcon
                  : ArrowUpDownIcon;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
                    className={cn("px-3 py-1 font-medium whitespace-nowrap", column.align === "right" && "text-right")}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(index)}
                      className={cn(
                        "group inline-flex h-11 min-w-11 cursor-pointer items-center gap-1 rounded-md outline-none mouse:h-9 hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50",
                        column.align === "right" && "flex-row-reverse",
                        active && "text-ink",
                      )}
                    >
                      {column.label}
                      <Icon
                        aria-hidden
                        className={cn("size-3 shrink-0", !active && "opacity-0 group-hover:opacity-60")}
                      />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr
                key={index}
                className="border-b border-line/60 transition-colors last:border-0 hover:bg-surface-hover/60 motion-reduce:transition-none"
              >
                {table.columns.map((column, cell) => (
                  <td
                    key={column.key}
                    className={cn(
                      "px-3 py-2 whitespace-nowrap",
                      column.align === "right" ? "text-right tabular-nums" : "text-ink-soft",
                    )}
                  >
                    {row.cells[cell]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {pages > 1 ? (
          <nav aria-label={t("pagination")} className="flex items-center gap-1 text-xs text-ink-muted">
            <Button type="button" variant="ghost" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>
              {t("previous")}
            </Button>
            <span className="tabular-nums">{t("page", { page: current + 1, pages })}</span>
            <Button type="button" variant="ghost" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
              {t("next")}
            </Button>
          </nav>
        ) : (
          <span className="text-xs text-ink-muted tabular-nums">{t("rows", { count: rows.length })}</span>
        )}
        {exportable && (
          <ExportFooter
            kinds={["csv"]}
            failed={failed}
            onExport={async () =>
              setFailed(!(await exportRows(id, table.csvHeader, table.rows.map((row) => row.csv))))
            }
          />
        )}
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Columns3Icon,
  FilterIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useActiveMembers } from "@/features/account/active-members";
import { formatCalendarDate, formatNumber } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { useColumnLabel } from "./column-label";
import {
  condValid,
  MAX_CONDS,
  nextSort,
  opsFor,
  QUICK,
  STALE_DAYS,
  type ColumnDef,
  type Cond,
  type ListView,
  type Op,
  type Quick,
} from "./list-view";
import { useCityCounts } from "./queries";

type Props = {
  defs: ColumnDef[];
  view: ListView;
  onView: (next: ListView) => void;
  /** How many contacts the filter finds in all; null while it is read. */
  total: number | null;
  shown: number;
  tableId: string | null;
  /** The columns the person chose: the list's own choice, absent where there are none. */
  columns?: {
    keys: string[];
    onChange: (keys: string[]) => void;
    defaults: string[];
  };
  /** Where the list has no headers to click (cards, Cold Calling) the sort select is always there. */
  alwaysSort?: boolean;
  className?: string;
};

/** The choice "the usual order" (a select has no empty value). */
const DEFAULT_SORT = "__default";

const filterable = (def: ColumnDef) => opsFor(def.kind).length > 0;

/** Filter, columns, quick filters, how many are shown, and the sort on a phone. */
export function ContactViewBar({ defs, view, onView, total, shown, tableId, columns, alwaysSort, className }: Props) {
  const t = useTranslations("contacts.view");
  const label = useColumnLabel();
  const settings = useFormatSettings();
  const [filtering, setFiltering] = useState(false);
  const [choosing, setChoosing] = useState(false);

  const sortValue = view.sort ? `${view.sort.col}|${view.sort.dir}` : DEFAULT_SORT;
  const sortItems = useMemo(
    () => [
      { value: DEFAULT_SORT, label: t("sortDefault") },
      ...defs
        .filter((def) => def.kind !== "table")
        .flatMap((def) => [
          { value: `${def.key}|asc`, label: t("sortAscending", { column: label(def) }) },
          { value: `${def.key}|desc`, label: t("sortDescending", { column: label(def) }) },
        ]),
    ],
    // `label` reads the same translations on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [defs, t],
  );

  function toggleQuick(quick: Quick) {
    const has = view.quick.includes(quick);
    onView({ ...view, quick: has ? view.quick.filter((item) => item !== quick) : [...view.quick, quick] });
  }

  const active = view.conds.length;
  const anything = active > 0 || view.quick.length > 0 || view.sort !== null;

  return (
    <div className={cn("flex flex-col gap-2", className)} data-testid="contact-view-bar">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          data-testid="contact-filter-open"
          onClick={() => setFiltering(true)}
        >
          <FilterIcon aria-hidden data-icon="inline-start" />
          {t("filter")}
          {active > 0 && (
            <span className="ml-1 grid min-w-5 place-items-center rounded-full bg-violet/20 px-1.5 text-xs text-violet tabular-nums">
              {formatNumber(active, {}, settings)}
            </span>
          )}
        </Button>
        {columns && (
          <Button variant="outline" data-testid="contact-columns-open" onClick={() => setChoosing(true)}>
            <Columns3Icon aria-hidden data-icon="inline-start" />
            {t("columnsButton")}
          </Button>
        )}
        {QUICK.map((quick) => {
          const on = view.quick.includes(quick);
          return (
            <button
              key={quick}
              type="button"
              aria-pressed={on}
              data-testid={`contact-quick-${quick}`}
              onClick={() => toggleQuick(quick)}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-8",
                on
                  ? "border-violet/60 bg-violet/15 text-ink"
                  : "border-line text-ink-soft hover:border-line-strong hover:text-ink",
              )}
            >
              {t(`quick.${quick}`, { days: STALE_DAYS })}
            </button>
          );
        })}
        {anything && (
          <button
            type="button"
            data-testid="contact-view-clear"
            onClick={() => onView({ sort: null, conds: [], quick: [] })}
            className="min-h-11 cursor-pointer px-2 text-sm text-ink-muted underline-offset-4 outline-none hover:text-ink hover:underline focus-visible:underline mouse:min-h-8"
          >
            {t("clear")}
          </button>
        )}
        <span
          role="status"
          aria-live="polite"
          data-testid="contact-count"
          className="ml-auto text-sm text-ink-muted tabular-nums"
        >
          {total === null
            ? ""
            : t("showing", {
                shown: formatNumber(Math.min(shown, total), {}, settings),
                total: formatNumber(total, {}, settings),
              })}
        </span>
      </div>

      {/* The cards of a phone have no headers to click. */}
      <div className={cn(!alwaysSort && "md:hidden")}>
        <Select
          value={sortValue}
          items={sortItems}
          onValueChange={(next) => {
            if (next === null) return;
            if (next === DEFAULT_SORT) return onView({ ...view, sort: null });
            const [col, dir] = next.split("|");
            onView({ ...view, sort: { col, dir: dir === "desc" ? "desc" : "asc" } });
          }}
        >
          <SelectTrigger aria-label={t("sort")} data-testid="contact-sort-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sortItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {active > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("activeFilters")}>
          {view.conds.map((cond, index) => (
            <li key={`${cond.col}-${index}`}>
              <CondChip
                cond={cond}
                defs={defs}
                onOpen={() => setFiltering(true)}
                onRemove={() => onView({ ...view, conds: view.conds.filter((_, at) => at !== index) })}
              />
            </li>
          ))}
        </ul>
      )}

      {filtering && (
        <FilterDialog
          defs={defs}
          conds={view.conds}
          tableId={tableId}
          onClose={() => setFiltering(false)}
          onApply={(conds) => {
            onView({ ...view, conds });
            setFiltering(false);
          }}
        />
      )}
      {choosing && columns && (
        <ColumnsDialog
          defs={defs}
          keys={columns.keys}
          defaults={columns.defaults}
          onClose={() => setChoosing(false)}
          onChange={columns.onChange}
        />
      )}
    </div>
  );
}

/** "Sort by this column" for a header: the next step of the cycle. */
export function sortAfterClick(view: ListView, col: string): ListView {
  return { ...view, sort: nextSort(view.sort, col) };
}

// ---------------------------------------------------------------------------
// What a condition says
// ---------------------------------------------------------------------------

function useCondText() {
  const t = useTranslations("contacts.view");
  const label = useColumnLabel();
  const settings = useFormatSettings();
  const members = useActiveMembers().data;
  return (cond: Cond, def: ColumnDef | undefined): string => {
    const name = def ? label(def) : cond.col;
    const value = (() => {
      switch (cond.op) {
        case "contains":
          return t("summary.contains", { value: cond.args[0] ?? "" });
        case "is":
          return t("summary.is", { value: cond.args[0] ?? "" });
        case "empty":
          return t("summary.empty");
        case "filled":
          return t("summary.filled");
        case "yes":
          return t("yes");
        case "no":
          return t("no");
        case "range": {
          const [from, to] = cond.args;
          const show = (day: string) => formatCalendarDate(day, settings);
          if (from && to) return `${show(from)} – ${show(to)}`;
          return from ? t("summary.from", { date: show(from) }) : t("summary.to", { date: show(to ?? "") });
        }
        case "in": {
          const names = cond.args.map((arg) => {
            if (def?.kind === "select") return def.options?.find((option) => option.key === arg)?.label ?? arg;
            if (def?.kind === "person") return members?.find((member) => member.userId === arg)?.name ?? arg;
            return arg;
          });
          return names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3}` : names.join(", ");
        }
      }
    })();
    return `${name}: ${value}`;
  };
}

function CondChip({
  cond,
  defs,
  onOpen,
  onRemove,
}: {
  cond: Cond;
  defs: ColumnDef[];
  onOpen: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("contacts.view");
  const text = useCondText()(cond, defs.find((def) => def.key === cond.col));
  return (
    <span
      data-testid="contact-filter-chip"
      className="inline-flex max-w-full items-center rounded-full border border-violet/40 bg-violet/10 text-sm text-ink"
    >
      <button
        type="button"
        onClick={onOpen}
        className="min-h-11 max-w-72 cursor-pointer truncate rounded-l-full pl-3.5 outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-8"
      >
        {text}
      </button>
      <button
        type="button"
        aria-label={t("removeFilter", { filter: text })}
        onClick={onRemove}
        className="grid size-11 cursor-pointer place-items-center rounded-r-full text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-8"
      >
        <XIcon aria-hidden className="size-3.5" />
      </button>
    </span>
  );
}

// ---------------------------------------------------------------------------
// The filter
// ---------------------------------------------------------------------------

function FilterDialog({
  defs,
  conds,
  tableId,
  onClose,
  onApply,
}: {
  defs: ColumnDef[];
  conds: Cond[];
  tableId: string | null;
  onClose: () => void;
  onApply: (conds: Cond[]) => void;
}) {
  const t = useTranslations("contacts.view");
  const label = useColumnLabel();
  const usable = defs.filter(filterable);
  // The first column to ask about: the city, the thing people look for most.
  const first = usable.find((def) => def.key === "city") ?? usable[0];
  const [draft, setDraft] = useState<Cond[]>(conds.length || !first ? conds : [blank(first)]);

  function update(index: number, next: Cond) {
    setDraft((current) => current.map((cond, at) => (at === index ? next : cond)));
  }

  return (
    <ResponsiveDialog open onOpenChange={(open) => !open && onClose()} title={t("filterTitle")} closeLabel={t("close")} className="w-[min(100vw-32px,640px)]">
      <div className="flex flex-col gap-4" data-testid="contact-filter-dialog">
        <p className="text-sm text-ink-soft">{t("filterHint")}</p>
        <ul className="flex flex-col gap-3">
          {draft.map((cond, index) => (
            <li key={index} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <CondRow
                cond={cond}
                defs={usable}
                tableId={tableId}
                label={label}
                onChange={(next) => update(index, next)}
                onRemove={() => setDraft((current) => current.filter((_, at) => at !== index))}
              />
            </li>
          ))}
        </ul>
        {draft.length < MAX_CONDS && first && (
          <Button
            variant="outline"
            className="self-start"
            data-testid="contact-filter-add"
            onClick={() => setDraft((current) => [...current, blank(first)])}
          >
            <PlusIcon aria-hidden data-icon="inline-start" />
            {t("addCondition")}
          </Button>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={() => onApply([])}>
            {t("clearFilters")}
          </Button>
          <Button data-testid="contact-filter-apply" onClick={() => onApply(draft.filter(condValid))}>
            {t("apply")}
          </Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}

function blank(def: ColumnDef): Cond {
  return { col: def.key, op: opsFor(def.kind)[0], args: [] };
}

function CondRow({
  cond,
  defs,
  tableId,
  label,
  onChange,
  onRemove,
}: {
  cond: Cond;
  defs: ColumnDef[];
  tableId: string | null;
  label: (def: ColumnDef) => string;
  onChange: (next: Cond) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("contacts.view");
  const def = defs.find((item) => item.key === cond.col) ?? defs[0];
  const colItems = defs.map((item) => ({ value: item.key, label: label(item) }));
  const opItems = opsFor(def.kind).map((op) => ({ value: op, label: t(`ops.${op}`) }));
  return (
    <>
      <div className="flex items-center gap-2">
        <Select
          value={def.key}
          items={colItems}
          onValueChange={(next) => {
            const target = defs.find((item) => item.key === next);
            if (target && target.key !== cond.col) onChange(blank(target));
          }}
        >
          <SelectTrigger aria-label={t("column")} className="min-w-0 flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {colItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={cond.op}
          items={opItems}
          onValueChange={(next) => {
            if (next) onChange({ ...cond, op: next as Op, args: [] });
          }}
        >
          <SelectTrigger aria-label={t("operator")} className="min-w-0 flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {opItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="icon" aria-label={t("removeCondition")} onClick={onRemove}>
          <XIcon aria-hidden />
        </Button>
      </div>
      <ValueEditor cond={cond} def={def} tableId={tableId} onChange={onChange} />
    </>
  );
}

function ValueEditor({
  cond,
  def,
  tableId,
  onChange,
}: {
  cond: Cond;
  def: ColumnDef;
  tableId: string | null;
  onChange: (next: Cond) => void;
}) {
  const t = useTranslations("contacts.view");
  if (cond.op === "contains" || cond.op === "is") {
    return (
      <Input
        value={cond.args[0] ?? ""}
        aria-label={t("value")}
        placeholder={t("valuePlaceholder")}
        data-testid="contact-filter-value"
        maxLength={200}
        onChange={(event) => onChange({ ...cond, args: [event.target.value] })}
      />
    );
  }
  if (cond.op === "range") {
    return (
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          {t("from")}
          <Input
            type="date"
            value={cond.args[0] ?? ""}
            data-testid="contact-filter-from"
            onChange={(event) => onChange({ ...cond, args: [event.target.value, cond.args[1] ?? ""] })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          {t("to")}
          <Input
            type="date"
            value={cond.args[1] ?? ""}
            data-testid="contact-filter-to"
            onChange={(event) => onChange({ ...cond, args: [cond.args[0] ?? "", event.target.value] })}
          />
        </label>
      </div>
    );
  }
  if (cond.op === "in") {
    if (def.kind === "city") return <CityChoice cond={cond} tableId={tableId} onChange={onChange} />;
    if (def.kind === "person") return <PersonChoice cond={cond} onChange={onChange} />;
    return (
      <Choice
        cond={cond}
        items={(def.options ?? []).map((option) => ({ value: option.key, label: option.label }))}
        onChange={onChange}
      />
    );
  }
  return null;
}

type ChoiceItem = { value: string; label: string; count?: number };

/** A list of values to tick; with many, a search above. */
function Choice({
  cond,
  items,
  onChange,
  loading,
}: {
  cond: Cond;
  items: ChoiceItem[];
  onChange: (next: Cond) => void;
  loading?: boolean;
}) {
  const t = useTranslations("contacts.view");
  const settings = useFormatSettings();
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const shown = needle ? items.filter((item) => item.label.toLowerCase().includes(needle)) : items;
  function toggle(value: string) {
    const has = cond.args.includes(value);
    onChange({ ...cond, args: has ? cond.args.filter((arg) => arg !== value) : [...cond.args, value] });
  }
  if (!loading && items.length === 0) return <p className="text-sm text-ink-muted">{t("noValues")}</p>;
  return (
    <div className="flex flex-col gap-2">
      {items.length > 8 && (
        <Input
          type="search"
          value={search}
          aria-label={t("searchValues")}
          placeholder={t("searchValues")}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      <ul className="flex max-h-56 flex-col overflow-y-auto" data-testid="contact-filter-choices">
        {shown.map((item) => (
          <li key={item.value}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm text-ink-soft hover:bg-surface-hover mouse:min-h-9">
              <Checkbox
                checked={cond.args.includes(item.value)}
                onCheckedChange={() => toggle(item.value)}
              />
              <span className="min-w-0 flex-1 truncate text-ink">{item.label}</span>
              {item.count !== undefined && (
                <span className="text-xs text-ink-muted tabular-nums">
                  {formatNumber(item.count, {}, settings)}
                </span>
              )}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The cities that are really in the table, with how many contacts each has. */
function CityChoice({
  cond,
  tableId,
  onChange,
}: {
  cond: Cond;
  tableId: string | null;
  onChange: (next: Cond) => void;
}) {
  const cities = useCityCounts(tableId);
  const items = useMemo(
    () => (cities.data ?? []).map((row) => ({ value: row.city, label: row.city, count: row.contacts })),
    [cities.data],
  );
  return <Choice cond={cond} items={items} loading={cities.isPending} onChange={onChange} />;
}

function PersonChoice({ cond, onChange }: { cond: Cond; onChange: (next: Cond) => void }) {
  const members = useActiveMembers();
  const items = useMemo(
    () => (members.data ?? []).map((member) => ({ value: member.userId, label: member.name })),
    [members.data],
  );
  return <Choice cond={cond} items={items} loading={members.isPending} onChange={onChange} />;
}

// ---------------------------------------------------------------------------
// The columns
// ---------------------------------------------------------------------------

function ColumnsDialog({
  defs,
  keys,
  defaults,
  onClose,
  onChange,
}: {
  defs: ColumnDef[];
  keys: string[];
  defaults: string[];
  onClose: () => void;
  onChange: (keys: string[]) => void;
}) {
  const t = useTranslations("contacts.view");
  const label = useColumnLabel();
  const byKey = new Map(defs.map((def) => [def.key, def]));
  // The shown ones in their order, then the rest; the name is always there.
  const shown = keys.filter((key) => key !== "name" && byKey.has(key));
  const hidden = defs.filter((def) => def.key !== "name" && !shown.includes(def.key)).map((def) => def.key);

  function move(key: string, by: -1 | 1) {
    const index = shown.indexOf(key);
    const target = index + by;
    if (index < 0 || target < 0 || target >= shown.length) return;
    const next = [...shown];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  return (
    <ResponsiveDialog open onOpenChange={(open) => !open && onClose()} title={t("columnsTitle")} closeLabel={t("close")}>
      <div className="flex flex-col gap-4" data-testid="contact-columns-dialog">
        <p className="text-sm text-ink-soft">{t("columnsHint")}</p>
        <ul className="flex flex-col">
          <li className="flex min-h-11 items-center gap-3 px-2 text-sm text-ink-muted">
            <Checkbox checked disabled aria-label={t("columns.name")} />
            <span className="flex-1">{t("columns.name")}</span>
          </li>
          {[...shown, ...hidden].map((key) => {
            const def = byKey.get(key)!;
            const on = shown.includes(key);
            const index = shown.indexOf(key);
            return (
              <li key={key} className="flex min-h-11 items-center gap-2 rounded-lg px-2 hover:bg-surface-hover">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm text-ink">
                  <Checkbox
                    checked={on}
                    data-testid={`contact-column-${key}`}
                    onCheckedChange={() => onChange(on ? shown.filter((item) => item !== key) : [...shown, key])}
                  />
                  <span className="truncate">{label(def)}</span>
                </label>
                {on && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("moveUp", { column: label(def) })}
                      disabled={index === 0}
                      onClick={() => move(key, -1)}
                    >
                      <ArrowUpIcon aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("moveDown", { column: label(def) })}
                      disabled={index === shown.length - 1}
                      onClick={() => move(key, 1)}
                    >
                      <ArrowDownIcon aria-hidden />
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={() => onChange(defaults)}>
            {t("resetColumns")}
          </Button>
          <Button onClick={onClose}>{t("done")}</Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}

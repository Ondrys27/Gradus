import { addDaysIso, dayRangeToInstants } from "@/features/calendar/calendar-logic";
import { fieldOptions } from "./field-logic";
import type { ContactField, FieldOption } from "./types";

/**
 * Sorting and filtering of the contact list (36.2), as data: what the address
 * holds, what each column means in the database, and the PostgREST filter a
 * condition becomes. Pure, so the list, Cold Calling, the pickers and the
 * connector (list_contacts) all ask the database the same way. The database
 * sorts and filters, never the browser.
 */

export type SortDir = "asc" | "desc";
export type ListSort = { col: string; dir: SortDir };

export const OPS = ["contains", "is", "empty", "filled", "in", "range", "yes", "no"] as const;
export type Op = (typeof OPS)[number];

/** One condition of a column; `args` are its values (a range: from, to as YYYY-MM-DD). */
export type Cond = { col: string; op: Op; args: string[] };

export const QUICK = ["mine", "unassigned", "stale"] as const;
export type Quick = (typeof QUICK)[number];

export type ListView = { sort: ListSort | null; conds: Cond[]; quick: Quick[] };
export const EMPTY_VIEW: ListView = { sort: null, conds: [], quick: [] };

/** A contact not reached for this long is "without contact" (quick filter). */
export const STALE_DAYS = 30;
export const MAX_CONDS = 12;
const MAX_ARGS = 100;
const MAX_ARG_LENGTH = 200;

export function isEmptyView(view: ListView): boolean {
  return view.sort === null && view.conds.length === 0 && view.quick.length === 0;
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export type ColumnKind = "text" | "city" | "select" | "boolean" | "date" | "person" | "table";

export const BUILTIN_COLUMNS = [
  "name",
  "phone",
  "email",
  "city",
  "table",
  "lastContact",
  "created",
  "owner",
] as const;
export type BuiltinColumn = (typeof BUILTIN_COLUMNS)[number];

/** Shown by default, in this order; the rest are chosen in "Columns". */
export const DEFAULT_COLUMNS: string[] = ["name", "phone", "email", "table", "lastContact"];

const FIELD_KEY = /^field\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function fieldColumnKey(fieldId: string): string {
  return `field.${fieldId}`;
}

export function fieldIdOf(col: string): string | null {
  return FIELD_KEY.exec(col)?.[1].toLowerCase() ?? null;
}

/** The column in the contact_list view; null for a column the database cannot sort or filter by. */
export function dbColumn(col: string): string | null {
  switch (col) {
    case "name":
      return "search_name";
    case "phone":
      return "phone";
    case "email":
      return "email";
    case "city":
      return "city";
    case "table":
      return "table_name";
    case "lastContact":
      return "last_contact_at";
    case "created":
      return "created_at";
    case "owner":
      return "owner_name";
  }
  const id = fieldIdOf(col);
  return id ? `answers->>${id}` : null;
}

export type ColumnDef = {
  key: string;
  kind: ColumnKind;
  /** The user's own field of the table (shown with its label). */
  field?: ContactField;
  options?: FieldOption[];
};

/** All the columns the list can show: built in and the fields of the selected table. */
export function columnDefs(fields: readonly ContactField[] = []): ColumnDef[] {
  const builtin: ColumnDef[] = [
    { key: "name", kind: "text" },
    { key: "phone", kind: "text" },
    { key: "email", kind: "text" },
    { key: "city", kind: "city" },
    { key: "table", kind: "table" },
    { key: "lastContact", kind: "date" },
    { key: "created", kind: "date" },
    { key: "owner", kind: "person" },
  ];
  const custom: ColumnDef[] = [...fields]
    .sort((a, b) => a.position - b.position)
    .map((field) => {
      const key = fieldColumnKey(field.id);
      switch (field.type) {
        case "select":
          return { key, kind: "select", field, options: fieldOptions(field.options) };
        case "boolean":
          return { key, kind: "boolean", field };
        case "date":
        case "datetime":
          return { key, kind: "date", field };
        default:
          return { key, kind: "text", field };
      }
    });
  return [...builtin, ...custom];
}

/** What can be asked of a column of this kind. */
export function opsFor(kind: ColumnKind): Op[] {
  switch (kind) {
    case "text":
      return ["contains", "is", "empty", "filled"];
    case "city":
    case "select":
      return ["in", "empty", "filled"];
    case "boolean":
      return ["yes", "no"];
    case "date":
      return ["range", "empty", "filled"];
    case "person":
      return ["in"];
    case "table":
      return [];
  }
}

/** The tables' own columns exist only while a table is selected. */
export function sanitizeView(view: ListView, defs: readonly ColumnDef[]): ListView {
  const byKey = new Map(defs.map((def) => [def.key, def]));
  const sort = view.sort && byKey.has(view.sort.col) ? view.sort : null;
  const conds = view.conds.filter((cond) => {
    const def = byKey.get(cond.col);
    return def !== undefined && opsFor(def.kind).includes(cond.op) && condValid(cond);
  });
  return { sort, conds: conds.slice(0, MAX_CONDS), quick: view.quick };
}

/** A condition that asks nothing (an empty word, no value picked) is left out. */
export function condValid(cond: Cond): boolean {
  switch (cond.op) {
    case "contains":
    case "is":
      return (cond.args[0] ?? "").trim() !== "";
    case "in":
      return cond.args.length > 0;
    case "range":
      return (cond.args[0] ?? "") !== "" || (cond.args[1] ?? "") !== "";
    default:
      return true;
  }
}

/** Click on a header: ascending, descending, none. */
export function nextSort(current: ListSort | null, col: string): ListSort | null {
  if (!current || current.col !== col) return { col, dir: "asc" };
  return current.dir === "asc" ? { col, dir: "desc" } : null;
}

// ---------------------------------------------------------------------------
// The address
// ---------------------------------------------------------------------------

export const SORT_PARAM = "sort";
export const FILTER_PARAM = "f";
export const QUICK_PARAM = "quick";
export const VIEW_PARAMS = [SORT_PARAM, FILTER_PARAM, QUICK_PARAM] as const;

function encodeCond(cond: Cond): string {
  return `${cond.col}:${cond.op}:${cond.args.map(encodeURIComponent).join(",")}`;
}

function decodeCond(text: string): Cond | null {
  const first = text.indexOf(":");
  const second = text.indexOf(":", first + 1);
  if (first < 1 || second < 0) return null;
  const col = text.slice(0, first);
  const op = text.slice(first + 1, second) as Op;
  if (!(OPS as readonly string[]).includes(op)) return null;
  const rest = text.slice(second + 1);
  let args: string[];
  try {
    args = rest === "" ? [] : rest.split(",").map(decodeURIComponent);
  } catch {
    return null;
  }
  if (args.length > MAX_ARGS || args.some((arg) => arg.length > MAX_ARG_LENGTH)) return null;
  if (dbColumn(col) === null) return null;
  return { col, op, args };
}

/** The sort, the conditions and the quick filters of an address (anything unknown is ignored). */
export function parseListView(params: URLSearchParams): ListView {
  let sort: ListSort | null = null;
  const rawSort = params.get(SORT_PARAM);
  if (rawSort) {
    const dot = rawSort.lastIndexOf(".");
    const col = rawSort.slice(0, dot);
    const dir = rawSort.slice(dot + 1);
    if (dot > 0 && (dir === "asc" || dir === "desc") && dbColumn(col) !== null) {
      sort = { col, dir };
    }
  }
  const conds = params
    .getAll(FILTER_PARAM)
    .flatMap((text) => {
      const cond = decodeCond(text);
      return cond ? [cond] : [];
    })
    .filter(condValid)
    .slice(0, MAX_CONDS);
  const quick = (params.get(QUICK_PARAM) ?? "")
    .split(",")
    .filter((item): item is Quick => (QUICK as readonly string[]).includes(item));
  return { sort, conds, quick: [...new Set(quick)] };
}

/** Writes the view into an address; everything else in it stays. */
export function writeListView(params: URLSearchParams, view: ListView): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const name of VIEW_PARAMS) next.delete(name);
  if (view.sort) next.set(SORT_PARAM, `${view.sort.col}.${view.sort.dir}`);
  for (const cond of view.conds) next.append(FILTER_PARAM, encodeCond(cond));
  if (view.quick.length) next.set(QUICK_PARAM, view.quick.join(","));
  return next;
}

export function hasViewParams(params: URLSearchParams): boolean {
  return VIEW_PARAMS.some((name) => params.has(name));
}

// ---------------------------------------------------------------------------
// The database's filter
// ---------------------------------------------------------------------------

/** A value inside a PostgREST filter: quoted, so commas and brackets mean nothing. */
function quote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** A word for LIKE: its wildcards are plain characters, `*` (a wildcard of PostgREST) goes. */
function likeWord(value: string): string {
  return value
    .replace(/\*/g, " ")
    .trim()
    .replace(/[\\%_]/g, (char) => `\\${char}`);
}

const TIMESTAMP_COLUMNS = new Set(["lastContact", "created"]);

/** Day bounds of a range on a date column; the second one is exclusive. */
function rangeBounds(cond: Cond, timeZone: string): { from: string | null; before: string | null } {
  const [from, to] = [cond.args[0] || null, cond.args[1] || null];
  if (TIMESTAMP_COLUMNS.has(cond.col)) {
    return {
      from: from ? dayRangeToInstants(from, from, timeZone).from : null,
      before: to ? dayRangeToInstants(to, to, timeZone).to : null,
    };
  }
  // A date or date-time answer is text: "2026-12-31T10:00" is before "2027-01-01".
  return {
    from,
    before: to ? addDaysIso(to, 1) : null,
  };
}

/** The alternatives (OR) a condition allows, as PostgREST filter terms. */
function condAlternatives(cond: Cond, timeZone: string): string[] {
  const db = dbColumn(cond.col);
  if (!db) return [];
  switch (cond.op) {
    case "contains":
      return [`${db}.ilike.${quote(`%${likeWord(cond.args[0] ?? "")}%`)}`];
    case "is":
      return [`${db}.ilike.${quote(likeWord(cond.args[0] ?? ""))}`];
    case "empty":
      return [`${db}.is.null`, `${db}.eq.""`];
    case "filled":
      return [`and(${db}.not.is.null,${db}.neq."")`];
    case "in":
      return [`${db}.in.(${cond.args.map(quote).join(",")})`];
    case "yes":
      return [`${db}.eq.true`];
    case "no":
      return [`${db}.eq.false`, `${db}.is.null`];
    case "range": {
      const { from, before } = rangeBounds(cond, timeZone);
      const parts = [
        ...(from ? [`${db}.gte.${quote(from)}`] : []),
        ...(before ? [`${db}.lt.${quote(before)}`] : []),
      ];
      return parts.length > 1 ? [`and(${parts.join(",")})`] : parts;
    }
  }
}

export type FilterContext = {
  userId: string;
  timeZone: string;
  /** When "now" is, for "without contact for 30 days". */
  now: Date;
};

/** The owner column is the id of the person; a condition on "owner" filters by it. */
function condGroups(cond: Cond, ctx: FilterContext): string[] {
  if (cond.col === "owner" && cond.op === "in") {
    return [`owner_id.in.(${cond.args.map(quote).join(",")})`];
  }
  return condAlternatives(cond, ctx.timeZone);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOBODY = "00000000-0000-0000-0000-000000000000";

/** The PostgREST filter of "own or given to" an account (contact_list columns of 36.1). */
export function ownContactsFilter(account: string): string {
  const id = UUID.test(account) ? account : NOBODY;
  return `owner_id.eq.${id},assignee_ids.cs.{${id}}`;
}

function quickGroup(quick: Quick, ctx: FilterContext): string {
  switch (quick) {
    case "mine":
      return ownContactsFilter(ctx.userId);
    case "unassigned":
      return "assignee_ids.eq.{}";
    case "stale": {
      const cutoff = new Date(ctx.now.getTime() - STALE_DAYS * 24 * 60 * 60 * 1000);
      return `last_contact_at.is.null,last_contact_at.lt.${quote(cutoff.toISOString())}`;
    }
  }
}

/** Every group must hold; the alternatives inside a group are joined by OR. */
export function listGroups(view: ListView, ctx: FilterContext): string[] {
  return [
    ...view.quick.map((quick) => quickGroup(quick, ctx)),
    ...view.conds.map((cond) => condGroups(cond, ctx).join(",")).filter((group) => group !== ""),
  ];
}

/**
 * One PostgREST `or` value that holds when every group holds (the way the list
 * already combines the search with "own contacts": one `or` around an `and`).
 */
export function combineGroups(groups: readonly string[]): string | null {
  if (groups.length === 0) return null;
  if (groups.length === 1) return groups[0];
  return `and(${groups.map((group) => `or(${group})`).join(",")})`;
}

export type OrderSpec = { column: string; ascending: boolean; nullsFirst: boolean };

/** How the database orders: the chosen column, then the usual order for ties. */
export function orderSpecs(sort: ListSort | null): OrderSpec[] {
  const column = sort ? dbColumn(sort.col) : null;
  if (!sort || !column) {
    return [
      { column: "last_contact_at", ascending: false, nullsFirst: false },
      { column: "created_at", ascending: false, nullsFirst: false },
      { column: "id", ascending: true, nullsFirst: false },
    ];
  }
  const ascending = sort.dir === "asc";
  const specs: OrderSpec[] = [{ column, ascending, nullsFirst: false }];
  // A column that is empty for many rows is sorted among them by the usual order.
  if (column !== "created_at") specs.push({ column: "created_at", ascending: false, nullsFirst: false });
  specs.push({ column: "id", ascending: true, nullsFirst: false });
  return specs;
}

/** The same view for another table keeps only what that table has. */
export function viewKey(tableId: string | null): string {
  return tableId ?? "all";
}

import type { Db } from "@/lib/ops";
import type { Json } from "@/types/database";
import { ToolError } from "./types";

/**
 * Undo of Grady's changes. A tool notes every record it changed: what it
 * inserted, for what it updated the fields' values before, and for what it
 * deleted the row as it was (28.7: a deletion through Grady can be taken
 * back like any other change). Undo takes back exactly that change: deletes
 * what was inserted, writes the old values back, inserts a deleted row
 * again. When a record changed since in some other way (its updated_at, or
 * for a table without one the changed fields, is no longer what the change
 * left; a deleted row that exists again), Undo says so and changes nothing.
 *
 * Everything goes with the user's own client: an undo is a write like any
 * other (RLS, guards, read-only mode).
 */

/** Tables a tool may write, and whether the database keeps their updated_at. */
export const UNDO_TABLES = {
  milestones: true,
  tasks: true,
  notes: true,
  note_links: false,
  contacts: true,
  contact_activities: true,
  deals: true,
  price_lists: true,
  price_list_items: true,
  offers: true,
  deal_contacts: true,
  crm_tasks: true,
  calendar_events: true,
  transactions: true,
  recurring_payments: true,
  invoices: true,
  finance_plan_cells: true,
  worker_groups: true,
  worker_group_members: false,
  note_folders: true,
  dashboard_layouts: true,
  deal_attachments: true,
  reward_entries: true,
  reward_plans: true,
  reward_plan_rules: true,
  workers: true,
  user_settings: true,
  profiles: true,
  event_types: true,
  availability_overrides: false,
  // Comments, links, files and relays of tasks (34.2): no updated_at; comments and
  // relays are taken back by their tools' own undo.
  task_comments: false,
  task_links: false,
  task_attachments: false,
  task_dependencies: false,
} as const;
export type UndoTable = keyof typeof UNDO_TABLES;

export type Match = Record<string, string | number>;

export type UndoRecord = {
  table: UndoTable;
  /** The row: its id, or the columns of its key (finance_plan_cells: row_id + week). */
  match: Match;
  op: "insert" | "update" | "delete";
  /** update: the changed fields as they were before. */
  before?: Record<string, Json>;
  /** delete: the row as it was, inserted again by Undo (only columns a client may write). */
  row?: Record<string, Json>;
  /**
   * delete: fields the database sets on its own at insert (a done task starts
   * open), written right after the row is back.
   */
  then?: Record<string, Json>;
  /**
   * The tool that made the change, in a bundle of several tools (meeting
   * notes): Undo hands the records of a tool with an undo of its own to it.
   */
  tool?: string;
  /** update: the same fields as the change left them (compared where there is no updated_at). */
  after?: Record<string, Json>;
  /** updated_at as the change left it; null for a table without one. */
  stamp?: string | null;
};

/** The row as it is now: its updated_at and the fields Undo compares, or null when it is gone. */
export type CurrentRow = Record<string, Json> | null;

export type UndoStep =
  | { kind: "delete"; record: UndoRecord }
  | { kind: "restore"; record: UndoRecord; values: Record<string, Json> }
  /** A deleted row goes back as it was. */
  | { kind: "reinsert"; record: UndoRecord; values: Record<string, Json> }
  /** Inserted and already gone (deleted with its parent, or by hand): nothing to do. */
  | { kind: "skip"; record: UndoRecord };

export type UndoPlan =
  { ok: true; steps: UndoStep[] } | { ok: false; reason: "changed" | "gone"; record: UndoRecord };

function same(a: Json | undefined, b: Json | undefined): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Whether the row is still as the change left it. */
function untouched(record: UndoRecord, row: Record<string, Json>): boolean {
  if (UNDO_TABLES[record.table] && record.stamp) {
    return same(row.updated_at, record.stamp) || sameInstant(row.updated_at, record.stamp);
  }
  for (const [field, value] of Object.entries(record.after ?? {})) {
    if (!same(row[field], value)) return false;
  }
  return true;
}

/** Postgres and JavaScript write the same instant differently (+00:00 / Z, precision). */
function sameInstant(a: Json | undefined, b: string): boolean {
  return typeof a === "string" && Date.parse(a) === Date.parse(b) && !Number.isNaN(Date.parse(b));
}

/**
 * What Undo does for the records of one action, newest first, or why it can
 * not: one record changed (or an updated one is gone) refuses the whole undo.
 */
export function planUndo(
  records: UndoRecord[],
  current: (record: UndoRecord) => CurrentRow,
): UndoPlan {
  const steps: UndoStep[] = [];
  for (const record of [...records].reverse()) {
    const row = current(record);
    if (record.op === "delete") {
      // Something with its key exists again: nothing is overwritten.
      if (row) return { ok: false, reason: "changed", record };
      steps.push({ kind: "reinsert", record, values: { ...(record.row ?? {}), ...record.match } });
      continue;
    }
    if (record.op === "insert") {
      if (!row) {
        steps.push({ kind: "skip", record });
        continue;
      }
      if (!untouched(record, row)) return { ok: false, reason: "changed", record };
      steps.push({ kind: "delete", record });
    } else {
      if (!row) return { ok: false, reason: "gone", record };
      if (!untouched(record, row)) return { ok: false, reason: "changed", record };
      steps.push({ kind: "restore", record, values: record.before ?? {} });
    }
  }
  return { ok: true, steps };
}

function keyOf(record: Pick<UndoRecord, "table" | "match">): string {
  return `${record.table}:${JSON.stringify(Object.entries(record.match).sort())}`;
}

type DbError = { code?: string; message?: string } | null;
type Filter = PromiseLike<{ data: unknown; error: DbError }> & {
  eq(column: string, value: string | number): Filter;
  select(columns: string): Filter;
  maybeSingle(): PromiseLike<{ data: unknown; error: DbError }>;
};
/** The few calls Undo makes, on any of its tables (the names are only known at run time). */
type LooseTable = {
  select(columns: string): Filter;
  insert(values: Record<string, Json>): Filter;
  update(values: Record<string, Json>): Filter;
  delete(): Filter;
};

function tableOf(db: Db, table: UndoTable): LooseTable {
  return db.from(table) as unknown as LooseTable;
}

function matching(query: Filter, match: Match): Filter {
  let next = query;
  for (const [column, value] of Object.entries(match)) next = next.eq(column, value);
  return next;
}

/** Columns read to check a record: updated_at, or the changed fields. */
function columnsOf(record: UndoRecord): string[] {
  const columns = new Set<string>(Object.keys(record.match));
  if (record.op === "delete") return [...columns];
  if (UNDO_TABLES[record.table]) columns.add("updated_at");
  for (const field of Object.keys(record.after ?? {})) columns.add(field);
  return [...columns];
}

/** One row of a table by its match, through RLS. */
export async function readRow(
  db: Db,
  table: UndoTable,
  match: Match,
  columns: string[],
): Promise<Record<string, Json> | null> {
  const { data, error } = await matching(
    tableOf(db, table).select(columns.join(", ")),
    match,
  ).maybeSingle();
  if (error) throw error;
  return (data as Record<string, Json> | null) ?? null;
}

/**
 * The fields of a row before an update, for its record. Throws notFound when
 * the user can not see the row (an id the model made up, or another space).
 */
export async function before(
  db: Db,
  table: UndoTable,
  match: Match,
  fields: string[],
): Promise<Record<string, Json>> {
  const row = await readRow(db, table, match, [...new Set([...Object.keys(match), ...fields])]);
  if (!row) throw new ToolError("notFound");
  const values: Record<string, Json> = {};
  for (const field of fields) values[field] = row[field] ?? null;
  return values;
}

/**
 * Notes how the change left each record (updated_at, or the changed
 * fields), right after the tool finished, so a later change is recognised.
 */
export async function stampRecords(db: Db, records: UndoRecord[]): Promise<UndoRecord[]> {
  const out: UndoRecord[] = [];
  for (const record of records) {
    // A tool that noted the state after the change itself (a custom undo) keeps it;
    // a deleted row has nothing to stamp.
    if (record.after || record.op === "delete") {
      out.push(record);
      continue;
    }
    const fields = record.op === "update" ? Object.keys(record.before ?? {}) : [];
    const columns = [
      ...new Set([
        ...Object.keys(record.match),
        ...(UNDO_TABLES[record.table] ? ["updated_at"] : []),
        ...fields,
      ]),
    ];
    const row = await readRow(db, record.table, record.match, columns).catch(() => null);
    const after: Record<string, Json> = {};
    for (const field of fields) after[field] = row?.[field] ?? null;
    out.push({
      ...record,
      ...(fields.length ? { after } : {}),
      stamp: UNDO_TABLES[record.table] ? ((row?.updated_at as string | undefined) ?? null) : null,
    });
  }
  return out;
}

/**
 * The stamps of an action of several steps refreshed once all of them ran:
 * a later step of the same action may touch a row an earlier one changed
 * (a task or a contact on a deal stamps the deal's last activity, a stage
 * move after the Close Date), and that is not a change "since" the action.
 * Only records stamped with updated_at; the rest compare their fields.
 */
export async function restampRecords(db: Db, records: UndoRecord[]): Promise<UndoRecord[]> {
  const out: UndoRecord[] = [];
  for (const record of records) {
    if (record.op === "delete" || !UNDO_TABLES[record.table] || !record.stamp) {
      out.push(record);
      continue;
    }
    const row = await readRow(db, record.table, record.match, [
      ...new Set([...Object.keys(record.match), "updated_at"]),
    ]).catch(() => null);
    const stamp = row?.updated_at;
    out.push(typeof stamp === "string" ? { ...record, stamp } : record);
  }
  return out;
}

export type UndoResult = { ok: true } | { ok: false; reason: "changed" | "gone" | "failed" };

/** Takes back the change of one action: checks every record first, then undoes them newest first. */
export async function undoRecords(db: Db, records: UndoRecord[]): Promise<UndoResult> {
  const rows = new Map<string, CurrentRow>();
  for (const record of records) {
    rows.set(keyOf(record), await readRow(db, record.table, record.match, columnsOf(record)));
  }
  const plan = planUndo(records, (record) => rows.get(keyOf(record)) ?? null);
  if (!plan.ok) return { ok: false, reason: plan.reason };
  for (const step of plan.steps) {
    if (step.kind === "skip") continue;
    if (step.kind === "reinsert") {
      const back = await reinsert(db, step.record, step.values);
      if (!back) return { ok: false, reason: "failed" };
      continue;
    }
    const table = tableOf(db, step.record.table);
    const query = step.kind === "delete" ? table.delete() : table.update(step.values);
    // The rows written come back: a write row level security filters out is no error, only no row.
    const { data, error } = await matching(query, step.record.match).select(
      Object.keys(step.record.match).join(", "),
    );
    if (error) {
      console.error("grady undo failed", step.record.table, error.code);
      return { ok: false, reason: "failed" };
    }
    if (!Array.isArray(data) || data.length === 0) {
      // A delete may find the row already gone with its parent; anything else was refused.
      const still =
        step.kind === "delete"
          ? await readRow(db, step.record.table, step.record.match, Object.keys(step.record.match))
          : true;
      if (still) {
        console.error("grady undo refused", step.record.table);
        return { ok: false, reason: "failed" };
      }
    }
  }
  return { ok: true };
}

/** A deleted row inserted again, then the fields the database set on its own put back. */
async function reinsert(
  db: Db,
  record: UndoRecord,
  values: Record<string, Json>,
): Promise<boolean> {
  const table = tableOf(db, record.table);
  const keys = Object.keys(record.match).join(", ");
  const { data, error } = await table.insert(values).select(keys);
  if (error || !Array.isArray(data) || data.length === 0) {
    console.error("grady undo could not restore", record.table, error?.code);
    return false;
  }
  if (record.then && Object.keys(record.then).length) {
    const { error: thenError } = await matching(table.update(record.then), record.match).select(
      keys,
    );
    if (thenError) {
      console.error("grady undo could not finish the restore", record.table, thenError.code);
      return false;
    }
  }
  return true;
}

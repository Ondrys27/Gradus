import type { Json } from "@/types/database";
import type { OpsEnv } from "@/lib/ops";

/**
 * The owner of a contact and the people it is given to (36.1), shared by the
 * screens and by the operations of Grady and the connected apps. The
 * database decides: only the owner of the company gives contacts and
 * changes owners (contacts_assign / _unassign / _set_owner / _assign_next),
 * a worker imports only their own (contacts_import). Pure code over the
 * database: no model is ever called here.
 */

export type AssignWhere = "contacts" | "detail" | "company" | "grady" | "mcp";
export type ImportWhere = "contacts" | "grady" | "mcp";

/** At most this many contacts in one call (the functions refuse more). */
export const ASSIGN_LIMIT = 5000;
/** At most this many people at once. */
export const PEOPLE_LIMIT = 20;
/** Rows of one import call (contacts_import). */
export const IMPORT_CHUNK = 500;
/** "Give N more" at most. */
export const NEXT_LIMIT = 500;

const unique = (ids: readonly string[]) => [...new Set(ids)];

export async function assignContacts(
  env: OpsEnv,
  args: {
    spaceId: string;
    contactIds: readonly string[];
    people: readonly string[];
    where: AssignWhere;
    byFilter?: boolean;
  },
): Promise<number> {
  const contacts = unique(args.contactIds).slice(0, ASSIGN_LIMIT);
  const people = unique(args.people).slice(0, PEOPLE_LIMIT);
  if (!contacts.length || !people.length) return 0;
  const { data, error } = await env.db.rpc("contacts_assign", {
    _space: args.spaceId,
    _contacts: contacts,
    _people: people,
  });
  if (error) throw error;
  const added = Number(data ?? 0);
  env.track("contacts_assigned", {
    count: Math.min(added, 100_000),
    people: people.length,
    where: args.where,
    by_filter: Boolean(args.byFilter),
  });
  return added;
}

export async function unassignContacts(
  env: OpsEnv,
  args: {
    spaceId: string;
    contactIds: readonly string[];
    /** Null = from everyone. */
    people: readonly string[] | null;
    where: Exclude<AssignWhere, "company">;
  },
): Promise<number> {
  const contacts = unique(args.contactIds).slice(0, ASSIGN_LIMIT);
  if (!contacts.length) return 0;
  const { data, error } = await env.db.rpc("contacts_unassign", {
    _space: args.spaceId,
    _contacts: contacts,
    ...(args.people ? { _people: unique(args.people).slice(0, PEOPLE_LIMIT) } : {}),
  });
  if (error) throw error;
  const removed = Number(data ?? 0);
  env.track("contacts_unassigned", { count: Math.min(removed, 100_000), where: args.where });
  return removed;
}

export async function setContactsOwner(
  env: OpsEnv,
  args: {
    spaceId: string;
    contactIds: readonly string[];
    ownerId: string;
    where: Exclude<AssignWhere, "company">;
  },
): Promise<number> {
  const contacts = unique(args.contactIds).slice(0, ASSIGN_LIMIT);
  if (!contacts.length) return 0;
  const { data, error } = await env.db.rpc("contacts_set_owner", {
    _space: args.spaceId,
    _contacts: contacts,
    _owner: args.ownerId,
  });
  if (error) throw error;
  const changed = Number(data ?? 0);
  env.track("contact_owner_changed", { count: Math.min(changed, 100_000), where: args.where });
  return changed;
}

/** "Give N more unreached": the next contacts of a table nobody has. */
export async function assignNextContacts(
  env: OpsEnv,
  args: { spaceId: string; person: string; tableId: string; count: number },
): Promise<number> {
  const count = Math.max(1, Math.min(NEXT_LIMIT, Math.round(args.count)));
  const { data, error } = await env.db.rpc("contacts_assign_next", {
    _space: args.spaceId,
    _person: args.person,
    _table: args.tableId,
    _count: count,
  });
  if (error) throw error;
  const added = Number(data ?? 0);
  env.track("contacts_assigned", {
    count: Math.min(added, 100_000),
    people: 1,
    where: "company",
    by_filter: true,
  });
  return added;
}

export type ContactFilter = {
  tableId?: string | null;
  city?: string | null;
  tag?: string | null;
  /** Only contacts nobody has yet. */
  unclaimed?: boolean;
  limit?: number;
};

/** Contacts of the company by a filter, oldest first (only the owner of the company). */
export async function pickContacts(
  env: Pick<OpsEnv, "db">,
  args: { spaceId: string } & ContactFilter,
): Promise<string[]> {
  const { data, error } = await env.db.rpc("contacts_pick", {
    _space: args.spaceId,
    ...(args.tableId ? { _table: args.tableId } : {}),
    ...(args.city?.trim() ? { _city: args.city.trim() } : {}),
    ...(args.tag?.trim() ? { _tag: args.tag.trim() } : {}),
    _unclaimed: Boolean(args.unclaimed),
    _limit: Math.max(1, Math.min(ASSIGN_LIMIT, args.limit ?? 100)),
  });
  if (error) throw error;
  return (data ?? []) as string[];
}

/** One contact of an import, as contacts_import() takes it (phone already in E.164). */
export type ImportRow = {
  company_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  city?: string | null;
  postal_code?: string | null;
  notes?: string | null;
  tags?: string[];
};

export type ImportResult = {
  created: number;
  duplicates: number;
  failed: number;
  /** Rows (1-based, over the whole import) that failed and why. */
  errors: { row: number; code: string }[];
};

export const EMPTY_IMPORT: ImportResult = { created: 0, duplicates: 0, failed: 0, errors: [] };

/** Adds the result of one call to the running total (row numbers moved by `offset`). */
export function addImportResult(total: ImportResult, part: ImportResult, offset: number): ImportResult {
  return {
    created: total.created + part.created,
    duplicates: total.duplicates + part.duplicates,
    failed: total.failed + part.failed,
    errors: [...total.errors, ...part.errors.map((error) => ({ ...error, row: error.row + offset }))].slice(
      0,
      200,
    ),
  };
}

function parseResult(data: Json | null): ImportResult {
  const value = (data ?? {}) as Record<string, unknown>;
  const num = (key: string) => (typeof value[key] === "number" ? (value[key] as number) : 0);
  const errors = Array.isArray(value.errors)
    ? (value.errors as unknown[]).flatMap((entry) => {
        const item = entry as { row?: unknown; code?: unknown };
        return typeof item.row === "number" && typeof item.code === "string"
          ? [{ row: item.row, code: item.code }]
          : [];
      })
    : [];
  return { created: num("created"), duplicates: num("duplicates"), failed: num("failed"), errors };
}

/**
 * Imports contacts in calls of 500 into one table, with an owner and the
 * people they go to (only the owner of the company names them). One event
 * for the whole import. `onProgress` hears the rows done so far.
 */
export async function importContacts(
  env: OpsEnv,
  args: {
    spaceId: string;
    rows: readonly ImportRow[];
    tableId?: string | null;
    ownerId?: string | null;
    people?: readonly string[];
    format: "csv" | "xlsx" | "tool";
    where: ImportWhere;
    onProgress?: (done: number) => void;
  },
): Promise<ImportResult> {
  let total = EMPTY_IMPORT;
  const people = unique(args.people ?? []).slice(0, PEOPLE_LIMIT);
  for (let start = 0; start < args.rows.length; start += IMPORT_CHUNK) {
    const chunk = args.rows.slice(start, start + IMPORT_CHUNK);
    const { data, error } = await env.db.rpc("contacts_import", {
      _space: args.spaceId,
      _rows: chunk as unknown as Json,
      ...(args.tableId ? { _table: args.tableId } : {}),
      ...(args.ownerId ? { _owner: args.ownerId } : {}),
      ...(people.length ? { _assignees: people } : {}),
    });
    if (error) throw error;
    total = addImportResult(total, parseResult(data), start);
    args.onProgress?.(Math.min(args.rows.length, start + chunk.length));
  }
  env.track("contacts_imported", {
    format: args.format,
    created: Math.min(total.created, 100_000),
    duplicates: Math.min(total.duplicates, 100_000),
    failed: Math.min(total.failed, 100_000),
    with_owner: Boolean(args.ownerId),
    people: people.length,
    where: args.where,
  });
  return total;
}

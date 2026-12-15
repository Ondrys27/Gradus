import { z } from "zod";
import {
  BUILTIN_COLUMNS,
  columnDefs,
  condValid,
  fieldColumnKey,
  MAX_CONDS,
  OPS,
  opsFor,
  QUICK,
  type ColumnDef,
  type Cond,
  type ListView,
} from "./list-view";
import type { ContactField } from "./types";

/**
 * How a connected app (list_contacts, search_records) asks for sorted and
 * filtered contacts (36.2): the same fields as the screen. A column is a
 * built-in name (name, phone, email, city, lastContact, created, owner) or the
 * id of a field of the table (tableId is then required); `list_contact_tables`
 * names them.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");

export const contactFilterInput = z.object({
  field: z.string().trim().min(1).max(60),
  op: z.enum(OPS),
  /** contains / is. */
  value: z.string().max(200).optional(),
  /** in: the cities, option keys of a select field, or user ids of owners. */
  values: z.array(z.string().max(200)).max(50).optional(),
  /** range (dates YYYY-MM-DD, either end may be left out). */
  from: day.optional(),
  to: day.optional(),
});

export const contactSortInput = z.object({
  by: z.string().trim().min(1).max(60),
  dir: z.enum(["asc", "desc"]).optional(),
});

/** The fields of a list request, shared by list_contacts and search_records. */
export const contactListShape = {
  tableId: z.uuid().optional(),
  sort: contactSortInput.optional(),
  filters: z.array(contactFilterInput).max(MAX_CONDS).optional(),
  quick: z.array(z.enum(QUICK)).max(QUICK.length).optional(),
};

export type ContactListInput = {
  sort?: z.infer<typeof contactSortInput>;
  filters?: z.infer<typeof contactFilterInput>[];
  quick?: (typeof QUICK)[number][];
};

/** Whether a request asks for any sorting or filtering of contacts. */
export function asksForList(input: ContactListInput & { tableId?: string }): boolean {
  return Boolean(input.tableId || input.sort || input.filters?.length || input.quick?.length);
}

function columnKey(field: string, defs: readonly ColumnDef[]): string | null {
  const wanted = field.trim();
  if ((BUILTIN_COLUMNS as readonly string[]).includes(wanted)) return wanted;
  const key = fieldColumnKey(wanted.toLowerCase());
  return defs.some((def) => def.key === key) ? key : null;
}

/** The view of a request, or what is wrong with it (the model gets the message and tries again). */
export function viewFromInput(
  input: ContactListInput,
  fields: readonly ContactField[],
): { view: ListView } | { error: string } {
  const defs = columnDefs(fields);
  let sort: ListView["sort"] = null;
  if (input.sort) {
    const col = columnKey(input.sort.by, defs);
    if (!col) return { error: `sort.by "${input.sort.by}" is not a column of this list` };
    sort = { col, dir: input.sort.dir ?? "asc" };
  }
  const conds: Cond[] = [];
  for (const filter of input.filters ?? []) {
    const col = columnKey(filter.field, defs);
    const def = defs.find((item) => item.key === col);
    if (!col || !def) {
      return { error: `filters.field "${filter.field}" is not a column (fields of a table need tableId)` };
    }
    if (!opsFor(def.kind).includes(filter.op)) {
      return {
        error: `"${filter.field}" cannot be filtered with "${filter.op}"; use ${opsFor(def.kind).join(", ") || "no filter"}`,
      };
    }
    const args =
      filter.op === "contains" || filter.op === "is"
        ? [filter.value ?? ""]
        : filter.op === "in"
          ? (filter.values ?? (filter.value ? [filter.value] : []))
          : filter.op === "range"
            ? [filter.from ?? "", filter.to ?? ""]
            : [];
    const cond: Cond = { col, op: filter.op, args };
    if (!condValid(cond)) return { error: `"${filter.field}" ${filter.op} needs a value` };
    conds.push(cond);
  }
  return { view: { sort, conds, quick: [...new Set(input.quick ?? [])] } };
}

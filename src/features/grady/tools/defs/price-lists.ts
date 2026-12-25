import { z } from "zod";
import {
  createPriceList,
  fetchPriceItems,
  fetchPriceLists,
  insertItems,
  type ItemPatch,
  patchPriceList,
  setItemsArchived,
} from "@/features/price-lists/ops";
import { itemDraftSchema, listInputSchema } from "@/features/price-lists/schemas";
import { nextPosition, normalizeUnit, roundPrice } from "@/features/price-lists/logic";
import { LIMITS, PRICE_ITEM_COLUMNS } from "@/features/price-lists/types";
import type { Json } from "@/types/database";
import { isCurrencyShape } from "@/lib/currency";
import { before as readBefore, readRow, type UndoRecord } from "../records";
import { defineTool, ToolError, type ToolContext } from "../types";
import { inserted, mustFind, ops, quoted, updated, uuid } from "./shared";

/** Price lists (36.3): what the business sells and for how much, next to the deals. */

const href = (id?: string) => `/app/pipeline?priceLists=${id ?? "all"}`;
const via = (ctx: ToolContext) => (ctx.via === "mcp" ? "mcp" : "grady");

async function readList(ctx: ToolContext, id: string) {
  return mustFind(
    ctx.db
      .from("price_lists")
      .select("id, name, currency, note, archived_at, position")
      .eq("user_id", ctx.workspaceId)
      .eq("id", id)
      .maybeSingle(),
  );
}

const itemInput = z.object({
  itemId: uuid.optional(),
  name: z.string().trim().min(1).max(LIMITS.itemName).optional(),
  description: z.string().trim().max(LIMITS.description).nullable().optional(),
  unit: z.string().trim().max(LIMITS.unit).optional(),
  unitPrice: z.number().min(0).max(LIMITS.price).optional(),
  vatRate: z.number().min(0).max(LIMITS.vatRate).nullable().optional(),
  code: z.string().trim().max(LIMITS.code).nullable().optional(),
});

type Stored = { id: string; values: Record<string, Json>; stamp: string | null };

export const priceListTools = [
  defineTool({
    name: "list_price_lists",
    section: "price_lists",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "List the company's price lists (name, currency, note, how many items). Archived lists only when asked for.",
    input: z.object({ includeArchived: z.boolean().optional() }),
    describe: (_input, t) => t("list_price_lists"),
    async execute(ctx, input) {
      const lists = await fetchPriceLists(ops(ctx), ctx.workspaceId);
      const counts = await ctx.db
        .from("price_list_items")
        .select("price_list_id")
        .eq("user_id", ctx.workspaceId)
        .is("archived_at", null)
        .limit(20000);
      if (counts.error) throw counts.error;
      const per = new Map<string, number>();
      for (const row of counts.data) per.set(row.price_list_id, (per.get(row.price_list_id) ?? 0) + 1);
      return {
        output: {
          priceLists: lists
            .filter((list) => input.includeArchived || list.archived_at === null)
            .map((list) => ({
              id: list.id,
              name: list.name,
              currency: list.currency,
              note: list.note,
              archived: list.archived_at !== null,
              items: per.get(list.id) ?? 0,
            })),
        },
        href: href(),
      };
    },
    undoable: false,
    invalidates: [],
  }),

  defineTool({
    name: "get_price_list",
    section: "price_lists",
    action: "view",
    kind: "read",
    risk: "instant",
    description:
      "Read one price list with its items: code, name, description, unit, unit price WITHOUT VAT (in the list's currency) and the VAT rate in percent (null = none). 100 items at a time; use offset for more. Archived items only when asked for.",
    input: z.object({
      priceListId: uuid,
      includeArchived: z.boolean().optional(),
      search: z.string().trim().max(100).optional(),
      offset: z.number().int().min(0).max(5000).optional(),
    }),
    describe: (_input, t) => t("get_price_list"),
    async execute(ctx, input) {
      const list = await readList(ctx, input.priceListId);
      const items = await fetchPriceItems(ops(ctx), ctx.workspaceId, list.id);
      const term = input.search?.toLowerCase();
      const matching = items.filter(
        (item) =>
          (input.includeArchived || item.archived_at === null) &&
          (!term ||
            `${item.code ?? ""} ${item.name} ${item.description ?? ""}`.toLowerCase().includes(term)),
      );
      const offset = input.offset ?? 0;
      return {
        output: {
          priceList: { id: list.id, name: list.name, currency: list.currency, note: list.note },
          total: matching.length,
          offset,
          items: matching.slice(offset, offset + 100).map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
            description: item.description,
            unit: item.unit,
            unitPrice: item.unit_price,
            vatRate: item.vat_rate,
            archived: item.archived_at !== null,
          })),
        },
        href: href(list.id),
      };
    },
    undoable: false,
    invalidates: [],
  }),

  defineTool({
    name: "save_price_list",
    section: "price_lists",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Create a price list (name, currency as an ISO code — default the user's, note) or change one by priceListId (name, currency, note, archived). Put the items in with save_price_list_items afterwards.",
    input: z.object({
      priceListId: uuid.optional(),
      name: z.string().trim().min(1).max(LIMITS.listName).optional(),
      currency: z.string().length(3).optional(),
      note: z.string().trim().max(LIMITS.note).nullable().optional(),
      archived: z.boolean().optional(),
    }),
    describe: (input, t) => t("save_price_list", { title: quoted(input.name ?? "") }),
    async execute(ctx, input) {
      if (!input.priceListId) {
        if (!input.name) throw new ToolError("invalid", "A new price list needs a name.");
        const parsed = listInputSchema.safeParse({
          name: input.name,
          currency: input.currency ?? ctx.settings.currency,
          note: input.note,
        });
        if (!parsed.success) throw new ToolError("invalid");
        const lists = await fetchPriceLists(ops(ctx), ctx.workspaceId);
        const { list } = await createPriceList(ops(ctx), {
          workspaceId: ctx.workspaceId,
          ...parsed.data,
          position: nextPosition(lists),
          via: via(ctx),
        });
        return {
          output: { priceListId: list.id },
          records: [inserted("price_lists", list.id)],
          summary: ctx.t("saved_price_list", { title: quoted(list.name) }),
          href: href(list.id),
        };
      }
      const current = await readList(ctx, input.priceListId);
      const patch: Record<string, string | null> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.currency !== undefined) {
        if (!isCurrencyShape(input.currency.toUpperCase())) throw new ToolError("invalid");
        patch.currency = input.currency.toUpperCase();
      }
      if (input.note !== undefined) patch.note = input.note || null;
      if (input.archived !== undefined) {
        patch.archived_at = input.archived ? new Date().toISOString() : null;
      }
      if (!Object.keys(patch).length) throw new ToolError("invalid", "Nothing to change.");
      const previous = await readBefore(
        ctx.db,
        "price_lists",
        { id: current.id },
        Object.keys(patch),
      );
      const what =
        input.archived !== undefined
          ? input.archived
            ? "archive"
            : "restore"
          : input.name !== undefined
            ? "name"
            : input.currency !== undefined
              ? "currency"
              : "note";
      const saved = await patchPriceList(ops(ctx), current.id, patch, what);
      return {
        output: { priceListId: saved.id },
        records: [updated("price_lists", saved.id, previous)],
        summary: ctx.t("saved_price_list", { title: quoted(saved.name) }),
        href: href(saved.id),
      };
    },
    undoable: true,
    invalidates: ["priceLists"],
  }),

  defineTool({
    name: "save_price_list_items",
    section: "price_lists",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Add or change many items of a price list at once (up to 500 in one call). An item without itemId is added (name needed, unit default ks, unitPrice default 0); with itemId only the given fields change. Prices are per unit WITHOUT VAT in the list's currency; vatRate is a percentage, only when the company is a VAT payer. More than 5 items wait for the user's Confirm. To make a list from pasted text: save_price_list first, then this.",
    input: z.object({
      priceListId: uuid,
      items: z.array(itemInput).min(1).max(LIMITS.perBatch),
    }),
    count: (input) => input.items.length,
    describe: (input, t) => t("save_price_list_items", { count: input.items.length, title: "" }),
    async prepare(ctx, input) {
      const list = await readList(ctx, input.priceListId);
      return {
        summary: ctx.t("save_price_list_items", { count: input.items.length, title: quoted(list.name) }),
        preview: input.items
          .slice(0, 12)
          .map((item) => item.name ?? "")
          .filter(Boolean)
          .join("\n"),
        href: href(list.id),
      };
    },
    async execute(ctx, input) {
      const list = await readList(ctx, input.priceListId);
      const existing = await fetchPriceItems(ops(ctx), ctx.workspaceId, list.id);
      const byId = new Map(existing.map((item) => [item.id, item]));
      const toAdd: z.output<typeof itemDraftSchema>[] = [];
      const toChange: { id: string; patch: Record<string, Json> }[] = [];
      for (const item of input.items) {
        if (item.itemId) {
          const current = byId.get(item.itemId);
          if (!current) throw new ToolError("notFound", `No such item ${item.itemId}.`);
          const patch: Record<string, Json> = {};
          if (item.name !== undefined) patch.name = item.name;
          if (item.description !== undefined) patch.description = item.description || null;
          if (item.unit !== undefined) patch.unit = normalizeUnit(item.unit);
          if (item.unitPrice !== undefined) patch.unit_price = roundPrice(item.unitPrice);
          if (item.vatRate !== undefined) patch.vat_rate = item.vatRate;
          if (item.code !== undefined) patch.code = item.code || null;
          if (Object.keys(patch).length) toChange.push({ id: current.id, patch });
          continue;
        }
        const parsed = itemDraftSchema.safeParse({
          name: item.name,
          description: item.description,
          unit: item.unit ? normalizeUnit(item.unit) : undefined,
          unit_price: item.unitPrice === undefined ? 0 : roundPrice(item.unitPrice),
          vat_rate: item.vatRate,
          code: item.code,
        });
        if (!parsed.success) throw new ToolError("invalid", "Every new item needs a name.");
        toAdd.push(parsed.data);
      }
      if (existing.length + toAdd.length > LIMITS.perList) {
        throw new ToolError("invalid", `A list holds at most ${LIMITS.perList} items.`);
      }

      const records: UndoRecord[] = [];
      const added = toAdd.length
        ? await insertItems(ops(ctx), {
            workspaceId: ctx.workspaceId,
            listId: list.id,
            items: toAdd,
            startPosition: nextPosition(existing),
            via: via(ctx),
          })
        : [];
      // One record for a hundred new items: undone in one query (see undo below).
      for (let from = 0; from < added.length; from += 100) {
        records.push({
          table: "price_list_items",
          match: { price_list_id: list.id },
          op: "insert",
          before: { ids: added.slice(from, from + 100).map((item) => item.id) },
          after: {},
          tool: "save_price_list_items",
        });
      }
      const stored: Stored[] = [];
      for (let from = 0; from < toChange.length; from += 20) {
        const results = await Promise.all(
          toChange.slice(from, from + 20).map(async ({ id, patch }) => {
            const current = byId.get(id)!;
            const values: Record<string, Json> = {};
            for (const key of Object.keys(patch)) {
              values[key] = ((current as unknown as Record<string, Json>)[key] ?? null) as Json;
            }
            const { data, error } = await ctx.db
              .from("price_list_items")
              .update(patch as ItemPatch)
              .eq("id", id)
              .select("id, updated_at")
              .single();
            if (error) throw error;
            return { id, values, stamp: data.updated_at } satisfies Stored;
          }),
        );
        stored.push(...results);
      }
      for (let from = 0; from < stored.length; from += 100) {
        records.push({
          table: "price_list_items",
          match: { price_list_id: list.id },
          op: "update",
          before: { rows: stored.slice(from, from + 100) as unknown as Json },
          after: {},
          tool: "save_price_list_items",
        });
      }
      if (toChange.length) ops(ctx).track("price_item_changed", { field: "name" });
      return {
        output: {
          priceListId: list.id,
          added: added.length,
          changed: stored.length,
          itemIds: added.map((item) => item.id),
        },
        records,
        summary: ctx.t("saved_price_items", {
          count: added.length + stored.length,
          title: quoted(list.name),
        }),
        href: href(list.id),
      };
    },
    undoable: true,
    // One query per hundred rows, not one per row; rows changed since are left alone.
    async undo(ctx, records) {
      for (const record of [...records].reverse()) {
        const listId = String(record.match.price_list_id);
        if (record.op === "insert") {
          const ids = (record.before?.ids as string[] | undefined) ?? [];
          if (!ids.length) continue;
          const { data, error } = await ctx.db
            .from("price_list_items")
            .select("id, created_at, updated_at")
            .eq("price_list_id", listId)
            .in("id", ids);
          if (error) return { ok: false, reason: "failed" };
          if (data.some((row) => row.created_at !== row.updated_at)) {
            return { ok: false, reason: "changed" };
          }
          const gone = await ctx.db
            .from("price_list_items")
            .delete()
            .eq("price_list_id", listId)
            .in("id", ids);
          if (gone.error) return { ok: false, reason: "failed" };
        } else {
          const rows = (record.before?.rows as unknown as Stored[] | undefined) ?? [];
          for (const row of rows) {
            const current = await readRow(ctx.db, "price_list_items", { id: row.id }, ["id", "updated_at"]);
            if (!current) return { ok: false, reason: "gone" };
            if (row.stamp && Date.parse(String(current.updated_at)) !== Date.parse(row.stamp)) {
              return { ok: false, reason: "changed" };
            }
          }
          for (const row of rows) {
            const { error } = await ctx.db
              .from("price_list_items")
              .update(row.values as ItemPatch)
              .eq("id", row.id);
            if (error) return { ok: false, reason: "failed" };
          }
        }
      }
      return { ok: true };
    },
    invalidates: ["priceLists"],
  }),

  defineTool({
    name: "archive_price_list_item",
    section: "price_lists",
    action: "update",
    kind: "write",
    risk: "instant",
    description:
      "Archive an item of a price list (hidden from the list, not lost) or bring it back with archived: false.",
    input: z.object({ itemId: uuid, archived: z.boolean().optional() }),
    describe: (_input, t) => t("archive_price_list_item", { title: "" }),
    async execute(ctx, input) {
      const archived = input.archived ?? true;
      const item = await mustFind(
        ctx.db
          .from("price_list_items")
          .select(PRICE_ITEM_COLUMNS)
          .eq("user_id", ctx.workspaceId)
          .eq("id", input.itemId)
          .maybeSingle(),
      );
      await setItemsArchived(ops(ctx), [item.id], archived);
      return {
        output: { itemId: item.id, archived },
        records: [updated("price_list_items", item.id, { archived_at: item.archived_at })],
        summary: ctx.t(archived ? "archived_price_item" : "restored_price_item", {
          title: quoted(item.name),
        }),
        href: href(item.price_list_id),
      };
    },
    undoable: true,
    invalidates: ["priceLists"],
  }),
];

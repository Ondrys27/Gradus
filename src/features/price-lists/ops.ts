import type { OpsEnv } from "@/lib/ops";
import { nextPosition } from "./logic";
import {
  PRICE_ITEM_COLUMNS,
  PRICE_LIST_COLUMNS,
  type ItemDraft,
  type PriceItem,
  type PriceList,
} from "./types";

/**
 * Every write to price lists, shared by the editor and by Grady's tools
 * (same row level security, same analytics). Nothing here knows about React.
 */

export type ListVia = "editor" | "sample" | "import" | "grady" | "mcp";
export type ItemVia = "row" | "paste" | "import" | "duplicate" | "move" | "grady" | "mcp";

/** A list holds hundreds of rows; the reads are bounded, not paged. */
const LIST_LIMIT = 200;
const ITEM_LIMIT = 5000;
const CHUNK = 200;

export async function fetchPriceLists(env: OpsEnv, workspaceId: string): Promise<PriceList[]> {
  const { data, error } = await env.db
    .from("price_lists")
    .select(PRICE_LIST_COLUMNS)
    .eq("user_id", workspaceId)
    .order("position")
    .order("created_at")
    .limit(LIST_LIMIT);
  if (error) throw error;
  return data;
}

export async function fetchPriceItems(
  env: OpsEnv,
  workspaceId: string,
  listId: string,
): Promise<PriceItem[]> {
  const { data, error } = await env.db
    .from("price_list_items")
    .select(PRICE_ITEM_COLUMNS)
    .eq("user_id", workspaceId)
    .eq("price_list_id", listId)
    .order("position")
    .order("created_at")
    .limit(ITEM_LIMIT);
  if (error) throw error;
  return data;
}

/** How many items each list has (active and archived), for the overview. */
export async function fetchItemCounts(
  env: OpsEnv,
  workspaceId: string,
): Promise<Record<string, number>> {
  const { data, error } = await env.db
    .from("price_list_items")
    .select("price_list_id")
    .eq("user_id", workspaceId)
    .is("archived_at", null)
    .limit(ITEM_LIMIT * 4);
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const row of data) counts[row.price_list_id] = (counts[row.price_list_id] ?? 0) + 1;
  return counts;
}

function rowOf(workspaceId: string, listId: string, draft: ItemDraft, position: number) {
  return {
    user_id: workspaceId,
    price_list_id: listId,
    name: draft.name,
    description: draft.description,
    unit: draft.unit,
    unit_price: draft.unit_price,
    vat_rate: draft.vat_rate,
    code: draft.code,
    position,
  };
}

/** Items in calls of 200; when one fails, what this call added is removed again. */
export async function insertItems(
  env: OpsEnv,
  args: {
    workspaceId: string;
    listId: string;
    items: readonly ItemDraft[];
    startPosition: number;
    via: ItemVia;
    /** Not recorded (a list made with its items records them once). */
    silent?: boolean;
  },
): Promise<PriceItem[]> {
  const added: PriceItem[] = [];
  try {
    for (let from = 0; from < args.items.length; from += CHUNK) {
      const chunk = args.items.slice(from, from + CHUNK);
      const { data, error } = await env.db
        .from("price_list_items")
        .insert(
          chunk.map((draft, index) =>
            rowOf(args.workspaceId, args.listId, draft, args.startPosition + from + index),
          ),
        )
        .select(PRICE_ITEM_COLUMNS);
      if (error) throw error;
      added.push(...data);
    }
  } catch (error) {
    if (added.length) {
      await env.db
        .from("price_list_items")
        .delete()
        .in(
          "id",
          added.map((item) => item.id),
        );
    }
    throw error;
  }
  if (!args.silent && added.length) {
    env.track("price_items_added", { via: args.via, count: added.length });
  }
  return added;
}

export async function createPriceList(
  env: OpsEnv,
  args: {
    workspaceId: string;
    name: string;
    currency: string;
    note?: string | null;
    position: number;
    via: ListVia;
    items?: readonly ItemDraft[];
  },
): Promise<{ list: PriceList; items: PriceItem[] }> {
  const { data, error } = await env.db
    .from("price_lists")
    .insert({
      user_id: args.workspaceId,
      name: args.name,
      currency: args.currency,
      note: args.note ?? null,
      position: args.position,
    })
    .select(PRICE_LIST_COLUMNS)
    .single();
  if (error) throw error;
  let items: PriceItem[] = [];
  try {
    if (args.items?.length) {
      items = await insertItems(env, {
        workspaceId: args.workspaceId,
        listId: data.id,
        items: args.items,
        startPosition: 0,
        via: "import",
        silent: true,
      });
    }
  } catch (failure) {
    await env.db.from("price_lists").delete().eq("id", data.id);
    throw failure;
  }
  env.track("price_list_created", { via: args.via, items: items.length });
  return { list: data, items };
}

export type ListPatch = Partial<Pick<PriceList, "name" | "currency" | "note" | "archived_at" | "position">>;

export async function patchPriceList(
  env: OpsEnv,
  id: string,
  patch: ListPatch,
  what?: "name" | "currency" | "note" | "archive" | "restore",
): Promise<PriceList> {
  const { data, error } = await env.db
    .from("price_lists")
    .update(patch)
    .eq("id", id)
    .select(PRICE_LIST_COLUMNS)
    .single();
  if (error) throw error;
  if (what) env.track("price_list_updated", { what });
  return data;
}

/** The items go with the list (the foreign key). */
export async function deletePriceList(env: OpsEnv, id: string, items: number): Promise<void> {
  const { error } = await env.db.from("price_lists").delete().eq("id", id);
  if (error) throw error;
  env.track("price_list_deleted", { items });
}

export type ItemPatch = Partial<
  Pick<PriceItem, "name" | "description" | "unit" | "unit_price" | "vat_rate" | "code">
>;

const FIELD_OF: Record<keyof ItemPatch, "code" | "name" | "description" | "unit" | "price" | "vat"> = {
  name: "name",
  description: "description",
  unit: "unit",
  unit_price: "price",
  vat_rate: "vat",
  code: "code",
};

export async function patchItem(env: OpsEnv, id: string, patch: ItemPatch): Promise<PriceItem> {
  const { data, error } = await env.db
    .from("price_list_items")
    .update(patch)
    .eq("id", id)
    .select(PRICE_ITEM_COLUMNS)
    .single();
  if (error) throw error;
  const key = (Object.keys(patch) as (keyof ItemPatch)[])[0];
  if (key) env.track("price_item_changed", { field: FIELD_OF[key] });
  return data;
}

/** Archive (hide, can come back) or bring back, for any number of items. */
export async function setItemsArchived(
  env: OpsEnv,
  ids: readonly string[],
  archived: boolean,
): Promise<void> {
  if (!ids.length) return;
  const { error } = await env.db
    .from("price_list_items")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .in("id", [...ids]);
  if (error) throw error;
  env.track("price_item_removed", { kind: archived ? "archive" : "restore" });
}

export async function deleteItems(env: OpsEnv, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await env.db.from("price_list_items").delete().in("id", [...ids]);
  if (error) throw error;
  env.track("price_item_removed", { kind: "delete" });
}

/** Items into another list of the space, at its end (the order inside follows `ids`). */
export async function moveItems(
  env: OpsEnv,
  args: { workspaceId: string; ids: readonly string[]; toListId: string },
): Promise<void> {
  const start = nextPosition(await fetchPriceItems(env, args.workspaceId, args.toListId));
  for (let index = 0; index < args.ids.length; index += 1) {
    const { error } = await env.db
      .from("price_list_items")
      .update({ price_list_id: args.toListId, position: start + index })
      .eq("id", args.ids[index]!);
    if (error) throw error;
  }
  env.track("price_items_added", { via: "move", count: args.ids.length });
}

/** The order of the list as the user left it: only the rows whose place changed are written. */
export async function reorderItems(
  env: OpsEnv,
  order: readonly { id: string; position: number }[],
  current: readonly Pick<PriceItem, "id" | "position">[],
): Promise<void> {
  const before = new Map(current.map((item) => [item.id, item.position]));
  const changed = order.filter((entry) => before.get(entry.id) !== entry.position);
  for (let from = 0; from < changed.length; from += 20) {
    const results = await Promise.all(
      changed
        .slice(from, from + 20)
        .map((entry) =>
          env.db.from("price_list_items").update({ position: entry.position }).eq("id", entry.id),
        ),
    );
    const failed = results.find((result) => result.error);
    if (failed?.error) throw failed.error;
  }
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { useWorkspaceId } from "@/features/account/workspace-queries";
import { useInvoiceProfile } from "@/features/invoices/queries";
import { clientOps } from "@/lib/ops-client";
import { moveId, nextPosition } from "./logic";
import {
  createPriceList,
  deleteItems,
  deletePriceList,
  fetchItemCounts,
  fetchPriceItems,
  fetchPriceLists,
  insertItems,
  moveItems,
  patchItem,
  patchPriceList,
  reorderItems,
  setItemsArchived,
  type ItemPatch,
  type ItemVia,
  type ListPatch,
  type ListVia,
} from "./ops";
import type { ItemDraft, PriceItem, PriceList } from "./types";

export const priceListKeys = {
  root: (userId: string, workspaceId: string) => ["priceLists", userId, workspaceId] as const,
  lists: (userId: string, workspaceId: string) =>
    ["priceLists", userId, workspaceId, "lists"] as const,
  counts: (userId: string, workspaceId: string) =>
    ["priceLists", userId, workspaceId, "counts"] as const,
  items: (userId: string, workspaceId: string, listId: string) =>
    ["priceLists", userId, workspaceId, "items", listId] as const,
};

function useScope() {
  const { user } = useSession();
  const workspaceId = useWorkspaceId();
  return { userId: user.id, workspaceId };
}

export function usePriceLists() {
  const { userId, workspaceId } = useScope();
  return useQuery({
    queryKey: priceListKeys.lists(userId, workspaceId),
    queryFn: () => fetchPriceLists(clientOps(), workspaceId),
  });
}

export function useItemCounts() {
  const { userId, workspaceId } = useScope();
  return useQuery({
    queryKey: priceListKeys.counts(userId, workspaceId),
    queryFn: () => fetchItemCounts(clientOps(), workspaceId),
  });
}

export function usePriceItems(listId: string | null) {
  const { userId, workspaceId } = useScope();
  return useQuery({
    queryKey: priceListKeys.items(userId, workspaceId, listId ?? ""),
    queryFn: () => fetchPriceItems(clientOps(), workspaceId, listId!),
    enabled: listId !== null,
  });
}

/**
 * Whether prices carry a VAT rate: the company is a VAT payer (as for
 * invoices), or an item already has one (a worker may not read the invoice
 * profile).
 */
export function useShowVat(items: readonly PriceItem[] | undefined): boolean {
  const profile = useInvoiceProfile();
  return Boolean(profile.data?.vat_payer) || Boolean(items?.some((item) => item.vat_rate !== null));
}

function useInvalidate() {
  const { userId, workspaceId } = useScope();
  const queryClient = useQueryClient();
  return (listId?: string) => {
    void queryClient.invalidateQueries({ queryKey: priceListKeys.lists(userId, workspaceId) });
    void queryClient.invalidateQueries({ queryKey: priceListKeys.counts(userId, workspaceId) });
    if (listId) {
      void queryClient.invalidateQueries({
        queryKey: priceListKeys.items(userId, workspaceId, listId),
      });
    }
  };
}

export function useCreatePriceList() {
  const { workspaceId } = useScope();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (args: {
      name: string;
      currency: string;
      note?: string | null;
      via: ListVia;
      items?: readonly ItemDraft[];
      lists: readonly PriceList[];
    }) =>
      createPriceList(clientOps(), {
        workspaceId,
        name: args.name,
        currency: args.currency,
        note: args.note,
        via: args.via,
        items: args.items,
        position: nextPosition(args.lists),
      }),
    onSettled: () => invalidate(),
  });
}

export function usePatchPriceList() {
  const { userId, workspaceId } = useScope();
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  const key = priceListKeys.lists(userId, workspaceId);
  return useMutation({
    mutationFn: (args: {
      id: string;
      patch: ListPatch;
      what: "name" | "currency" | "note" | "archive" | "restore";
    }) => patchPriceList(clientOps(), args.id, args.patch, args.what),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PriceList[]>(key);
      if (previous) {
        queryClient.setQueryData<PriceList[]>(
          key,
          previous.map((list) => (list.id === id ? { ...list, ...patch } : list)),
        );
      }
      return { previous };
    },
    onError: (_error, _args, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => invalidate(),
  });
}

export function useDeletePriceList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (args: { id: string; items: number }) =>
      deletePriceList(clientOps(), args.id, args.items),
    onSettled: () => invalidate(),
  });
}

export function useAddItems() {
  const { workspaceId } = useScope();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (args: {
      listId: string;
      items: readonly ItemDraft[];
      existing: readonly PriceItem[];
      via: ItemVia;
    }) =>
      insertItems(clientOps(), {
        workspaceId,
        listId: args.listId,
        items: args.items,
        startPosition: nextPosition(args.existing),
        via: args.via,
      }),
    onSettled: (_data, _error, args) => invalidate(args.listId),
  });
}

/** One field of one item; shown at once, taken back when the database refuses. */
export function usePatchItem(listId: string) {
  const { userId, workspaceId } = useScope();
  const queryClient = useQueryClient();
  const key = priceListKeys.items(userId, workspaceId, listId);
  return useMutation({
    mutationFn: (args: { id: string; patch: ItemPatch }) =>
      patchItem(clientOps(), args.id, args.patch),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PriceItem[]>(key);
      if (previous) {
        queryClient.setQueryData<PriceItem[]>(
          key,
          previous.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        );
      }
      return { previous };
    },
    onError: (_error, _args, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useArchiveItems(listId: string) {
  const { userId, workspaceId } = useScope();
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  const key = priceListKeys.items(userId, workspaceId, listId);
  return useMutation({
    mutationFn: (args: { ids: readonly string[]; archived: boolean }) =>
      setItemsArchived(clientOps(), args.ids, args.archived),
    onMutate: async ({ ids, archived }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PriceItem[]>(key);
      if (previous) {
        const at = archived ? new Date().toISOString() : null;
        queryClient.setQueryData<PriceItem[]>(
          key,
          previous.map((item) => (ids.includes(item.id) ? { ...item, archived_at: at } : item)),
        );
      }
      return { previous };
    },
    onError: (_error, _args, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => invalidate(listId),
  });
}

export function useDeleteItems(listId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (ids: readonly string[]) => deleteItems(clientOps(), ids),
    onSettled: () => invalidate(listId),
  });
}

export function useMoveItems(fromListId: string) {
  const { workspaceId } = useScope();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (args: { ids: readonly string[]; toListId: string }) =>
      moveItems(clientOps(), { workspaceId, ...args }),
    onSettled: (_data, _error, args) => {
      invalidate(fromListId);
      invalidate(args.toListId);
    },
  });
}

/** The row dragged to a new place: the list follows at once, the positions are written after. */
export function useReorderItems(listId: string) {
  const { userId, workspaceId } = useScope();
  const queryClient = useQueryClient();
  const key = priceListKeys.items(userId, workspaceId, listId);
  return useMutation({
    mutationFn: async (args: { id: string; overId: string; items: readonly PriceItem[] }) => {
      const ids = args.items.map((item) => item.id);
      const target = ids.indexOf(args.overId);
      const next = moveId(ids, args.id, target);
      await reorderItems(
        clientOps(),
        next.map((id, position) => ({ id, position })),
        args.items,
      );
    },
    onMutate: async ({ id, overId, items }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PriceItem[]>(key);
      const ids = items.map((item) => item.id);
      const next = moveId(ids, id, ids.indexOf(overId));
      const byId = new Map((previous ?? items).map((item) => [item.id, item]));
      queryClient.setQueryData<PriceItem[]>(
        key,
        next.flatMap((itemId, position) => {
          const item = byId.get(itemId);
          return item ? [{ ...item, position }] : [];
        }),
      );
      return { previous };
    },
    onError: (_error, _args, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}

"use client";

import { useCallback } from "react";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { activityKeys } from "@/features/workers/company/activity-queries";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/types/database";
import { pipelineKeys } from "../queries";
import type { DealActivity } from "../types";
import {
  createDealEntryAction,
  deleteDealEntryAction,
  editDealEntryAction,
  type CreateDealEntryInput,
  type DealEntryActionError,
  type EditDealEntryInput,
} from "./actions";
import { ENTRY_FILES_BUCKET, entryFilePath } from "./entries";

/**
 * A deal's history on the screen (33.1): write, change and delete an entry
 * at once (optimistically, taken back when the server says no), upload a
 * file into the deal's folder and open one by a short signed link. The
 * entries live in the same list as the deal's other history rows.
 */

export class DealEntryFailure extends Error {
  constructor(readonly code: DealEntryActionError) {
    super(code);
  }
}

function listKey(userId: string, dealId: string) {
  return pipelineKeys.dealActivities(userId, dealId);
}

/** Newest first by when it happened, as the database returns them. */
function sorted(list: DealActivity[]): DealActivity[] {
  return [...list].sort(
    (a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at) || b.id.localeCompare(a.id),
  );
}

/** What else shows an entry: the board's last activity, contacts' history, the company's activity. */
function refreshAround(queryClient: QueryClient, userId: string) {
  void queryClient.invalidateQueries({ queryKey: pipelineKeys.deals(userId) });
  void queryClient.invalidateQueries({ queryKey: ["contacts", userId, "activities"] });
  void queryClient.invalidateQueries({ queryKey: activityKeys.all(userId) });
}

export function useAddDealEntry(dealId: string) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = listKey(user.id, dealId);
  return useMutation({
    mutationFn: async (input: Omit<CreateDealEntryInput, "dealId">) => {
      const result = await createDealEntryAction({ ...input, dealId });
      if (!result.ok) throw new DealEntryFailure(result.error);
      return result.data;
    },
    onMutate: async (input) => {
      // Cancelling a list that is still loading for the first time leaves it
      // without data and without a fetch (pending for good, the history stays
      // a skeleton); so the entry goes in anyway and the list is read again
      // once the server has it (`partial`).
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<DealActivity[]>(key);
      const now = new Date().toISOString();
      const optimistic: DealActivity = {
        id: input.id,
        deal_id: dealId,
        contact_id: input.contactId,
        type: input.type,
        content: input.content.trim(),
        occurred_at: input.occurredAt ?? now,
        created_at: now,
        edited_at: null,
        actor_id: user.id,
        attachments: input.files.map((file) => ({ ...file, size: 1 })) as unknown as NonNullable<Json>,
      };
      queryClient.setQueryData<DealActivity[]>(key, (list) =>
        sorted([optimistic, ...(list ?? []).filter((row) => row.id !== input.id)]),
      );
      return { previous, partial: !previous };
    },
    onError: (_error, input, context) => {
      // Back as it was: the entry was not written.
      queryClient.setQueryData<DealActivity[]>(key, (list) =>
        list?.filter((row) => row.id !== input.id),
      );
      if (context?.partial) void queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: (row, _input, context) => {
      queryClient.setQueryData<DealActivity[]>(key, (list) =>
        sorted([row, ...(list ?? []).filter((item) => item.id !== row.id)]),
      );
      // Only the new entry is known: the rest of the history is read now.
      if (context?.partial) void queryClient.invalidateQueries({ queryKey: key });
      refreshAround(queryClient, user.id);
    },
  });
}

export function useEditDealEntry(dealId: string) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = listKey(user.id, dealId);
  return useMutation({
    mutationFn: async (input: EditDealEntryInput) => {
      const result = await editDealEntryAction(input);
      if (!result.ok) throw new DealEntryFailure(result.error);
      return result.data;
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<DealActivity[]>(key);
      if (previous) {
        queryClient.setQueryData<DealActivity[]>(
          key,
          sorted(
            previous.map((row) =>
              row.id === input.id
                ? {
                    ...row,
                    ...(input.type ? { type: input.type } : {}),
                    ...(input.content !== undefined ? { content: input.content.trim() } : {}),
                    ...(input.occurredAt ? { occurred_at: input.occurredAt } : {}),
                    edited_at: new Date().toISOString(),
                  }
                : row,
            ),
          ),
        );
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (row) => {
      queryClient.setQueryData<DealActivity[]>(key, (list) =>
        list ? sorted(list.map((item) => (item.id === row.id ? row : item))) : list,
      );
      void queryClient.invalidateQueries({ queryKey: ["contacts", user.id, "activities"] });
    },
  });
}

export function useDeleteDealEntry(dealId: string) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = listKey(user.id, dealId);
  return useMutation({
    mutationFn: async (entryId: string) => {
      const result = await deleteDealEntryAction(entryId);
      if (!result.ok) throw new DealEntryFailure(result.error);
      return entryId;
    },
    onMutate: async (entryId) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<DealActivity[]>(key);
      if (previous) {
        queryClient.setQueryData<DealActivity[]>(
          key,
          previous.filter((row) => row.id !== entryId),
        );
      }
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["contacts", user.id, "activities"] });
      void queryClient.invalidateQueries({ queryKey: ["mcp"] });
    },
  });
}

/** Uploads a file into the deal's folder; the entry names it when it is saved. */
export async function uploadEntryFile(
  space: string,
  dealId: string,
  file: File,
  mime: string,
): Promise<{ path: string; name: string; type: string }> {
  const path = entryFilePath(space, dealId, crypto.randomUUID(), file.name);
  const { error } = await createClient()
    .storage.from(ENTRY_FILES_BUCKET)
    .upload(path, file, { contentType: mime, upsert: false });
  if (error) throw error;
  return { path, name: file.name.slice(0, 200) || "soubor", type: mime };
}

/** Takes back an upload that was never saved (removed before Enter). */
export async function removeUploadedFile(path: string): Promise<void> {
  await createClient().storage.from(ENTRY_FILES_BUCKET).remove([path]);
}

/** Opens a file of an entry by a link valid for a minute (the bucket's rules decide). */
export function useOpenEntryFile() {
  return useCallback(async (path: string, download?: string) => {
    const { data, error } = await createClient()
      .storage.from(ENTRY_FILES_BUCKET)
      .createSignedUrl(path, 60, download ? { download } : undefined);
    if (error || !data) throw error ?? new Error("no link");
    return data.signedUrl;
  }, []);
}

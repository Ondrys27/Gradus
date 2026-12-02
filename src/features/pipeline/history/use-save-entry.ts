"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import type { CreateDealEntryInput } from "./actions";
import type { ComposerPayload } from "./composer";
import { errorKey } from "./entry-item";
import { DealEntryFailure, useAddDealEntry } from "./queries";

/**
 * Saving the field into a deal's history: a new id made here (a second Enter
 * or a retry never writes twice), the entry on screen at once, and the reason
 * in words when the server refuses it (the field then gets its text back).
 */
export function useSaveDealEntry(
  dealId: string,
  from: CreateDealEntryInput["from"],
  contactId: string | null = null,
) {
  const t = useTranslations("pipeline.history");
  const add = useAddDealEntry(dealId);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(
    async (payload: ComposerPayload): Promise<boolean> => {
      setError(null);
      try {
        await add.mutateAsync({
          id: crypto.randomUUID(),
          type: payload.type,
          content: payload.content,
          occurredAt: payload.occurredAt,
          contactId,
          files: payload.files,
          from,
        });
        return true;
      } catch (failure) {
        setError(
          failure instanceof DealEntryFailure
            ? t(`errors.${errorKey(failure.code)}`)
            : t("errors.failed"),
        );
        return false;
      }
    },
    [add, contactId, from, t],
  );

  return { submit, error, pending: add.isPending };
}

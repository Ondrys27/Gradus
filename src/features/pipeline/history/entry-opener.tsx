"use client";

import { createContext, useContext } from "react";

/**
 * Opens the small window of a quick entry for a deal (33.1); the pipeline
 * gives it to its cards (the ⋯ menu and N on a chosen card). Null where no
 * window can open (the drag overlay, a list without one).
 */
export const DealEntryOpener = createContext<((dealId: string) => void) | null>(null);

export function useDealEntryOpener(): ((dealId: string) => void) | null {
  return useContext(DealEntryOpener);
}

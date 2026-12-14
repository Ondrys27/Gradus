"use client";

import { useState, type ReactNode } from "react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { CelebrationProvider } from "@/components/celebration/celebration-provider";
import { scheduleTaskEmails } from "@/features/task-collab/dispatch-client";
import { holdUntilContent } from "@/lib/content-hydrated";
import { useMotionLevel } from "@/lib/motion-preference";

/** How long read data counts as fresh (no new request at all). */
export const QUERY_STALE_MS = 60_000;
/** How long data no screen uses stays in memory for the way back. */
export const QUERY_CACHE_MS = 30 * 60_000;

export function Providers({ children }: { children: ReactNode }) {
  const motion = useMotionLevel();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        // A section read in the last minute is shown as it is; an older one is
        // shown at once from the cache and read again quietly (35.1). Kept
        // half an hour, so coming back to a section never starts empty.
        // On a full load, what the frame reads waits until the page under
        // its skeleton has hydrated, or the page would hydrate with data its
        // server HTML did not have (content-hydrated.ts).
        defaultOptions: {
          queries: {
            staleTime: QUERY_STALE_MS,
            gcTime: QUERY_CACHE_MS,
            refetchOnWindowFocus: false,
            persister: holdUntilContent,
          },
        },
        // A saved change may have told someone about a task (assigned, due
        // date, a comment): the server sends the e-mails of it (34.2).
        mutationCache: new MutationCache({ onSuccess: () => scheduleTaskEmails() }),
      }),
  );

  return (
    // Safety net: Framer Motion drops transform and layout animations when the
    // OS asks for reduced motion, and always when the person chose "off" (35.2);
    // "subtle" keeps the small motion (the gliding tab, a tick) the level allows.
    <MotionConfig reducedMotion={motion === "off" ? "always" : "user"}>
      <QueryClientProvider client={queryClient}>
        <CelebrationProvider>{children}</CelebrationProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}

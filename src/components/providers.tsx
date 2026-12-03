"use client";

import { useState, type ReactNode } from "react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { CelebrationProvider } from "@/components/celebration/celebration-provider";
import { scheduleTaskEmails } from "@/features/task-collab/dispatch-client";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } },
        // A saved change may have told someone about a task (assigned, due
        // date, a comment): the server sends the e-mails of it (34.2).
        mutationCache: new MutationCache({ onSuccess: () => scheduleTaskEmails() }),
      }),
  );

  return (
    // Safety net: Framer Motion drops transform animations when the OS asks for reduced motion.
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <CelebrationProvider>{children}</CelebrationProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}

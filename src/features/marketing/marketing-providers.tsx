"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "framer-motion";
import { CelebrationProvider } from "@/components/celebration/celebration-provider";

/**
 * The website needs no data layer: motion that respects the OS setting, and
 * the app's own celebration for the milestone the visitor finishes (38.5).
 */
export function MarketingProviders({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <CelebrationProvider>{children}</CelebrationProvider>
    </MotionConfig>
  );
}

"use client";

import type { ReactNode } from "react";
import { useIsFirstPaint } from "@/lib/first-paint";

/**
 * The root of every page of the app (35.2): the page fades in where its
 * skeleton stood, risen a few pixels (`data-reveal`, globals.css → Motion),
 * and the groups inside take their turns (<Stagger>). Never waits for data.
 * The page the app starts on is painted straight away: the server's HTML
 * must be visible before any JavaScript runs. `data-page-root` is what the
 * change of section fades out where the browser has no View Transitions API.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const firstPaint = useIsFirstPaint();
  return (
    <div data-page-root="" data-reveal={firstPaint ? undefined : ""}>
      {children}
    </div>
  );
}

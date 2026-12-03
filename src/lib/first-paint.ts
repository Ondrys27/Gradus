"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

let hydrated = false;

const subscribeNothing = () => () => {};

/**
 * True for components that are part of the server-rendered first paint.
 * An entrance animation there would ship the content at opacity 0 and keep it
 * invisible until the JavaScript runs, which is what makes a slow phone feel
 * slow (and what Lighthouse scores as late LCP). Anything mounted later, such
 * as the next page after a client-side navigation, gets `false` and animates.
 *
 * A page streamed in under its skeleton (loading.tsx, 35.1) hydrates after the
 * app frame, so "the first render of the app" is not enough: whatever React
 * is hydrating (the server snapshot of useSyncExternalStore) counts as the
 * first paint too, or the browser would render it hidden against the
 * server's visible HTML.
 */
export function useIsFirstPaint(): boolean {
  const hydrating = useSyncExternalStore(
    subscribeNothing,
    () => false,
    () => true,
  );
  const [firstPaint] = useState(() => hydrating || !hydrated);
  useEffect(() => {
    hydrated = true;
  }, []);
  return firstPaint;
}

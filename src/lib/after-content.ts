"use client";

import { useEffect, useSyncExternalStore } from "react";
import { whenContentHydrated } from "./content-hydrated";
import { whenIdle } from "./idle";

/**
 * Whether the app's first page is on screen (hydrated, content-hydrated.ts)
 * and the browser has a moment (35.1). What runs in the background (Grady's dock, chat sync, online
 * status, the install offer) waits for it, so the first page never shares the
 * network and the main thread with them. Once true it stays true for the
 * life of the page: a change of page does not wait again.
 */
let ready = false;
let scheduled = false;
const listeners = new Set<() => void>();

/** The longest the background waits for an idle moment after the first paint. */
export const AFTER_CONTENT_TIMEOUT_MS = 1500;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function markReady() {
  if (ready) return;
  ready = true;
  for (const listener of listeners) listener();
}

function schedule() {
  if (scheduled || ready) return;
  scheduled = true;
  // The page under its skeleton has hydrated, two frames later it has been
  // painted, then wait for the main thread.
  void whenContentHydrated().then(() =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        whenIdle(markReady, AFTER_CONTENT_TIMEOUT_MS);
      }),
    ),
  );
}

export function useAfterContent(): boolean {
  const value = useSyncExternalStore(
    subscribe,
    () => ready,
    () => false,
  );
  useEffect(schedule, []);
  return value;
}

/** For tests: start over as a freshly loaded page. */
export function resetAfterContent() {
  ready = false;
  scheduled = false;
}

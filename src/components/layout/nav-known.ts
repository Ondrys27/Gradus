"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import type { NavKey } from "./nav-items";
import { newlyGranted, parseNavKeys } from "./nav-known-logic";

/**
 * The dot beside a section a worker just received (32.2): when the owner
 * opens a section to them, it joins the end of its group (or of their list)
 * and glows once, until they open it. What this browser has already shown
 * them is kept per account and company in localStorage, so the first paint
 * after a grant knows what is new; the first paint ever stores the menu as
 * it is and shows no dot. A nicety of this device, not data: nothing of it
 * is written to the database.
 */

const storageKey = (userId: string, spaceId: string) => `gradus.nav.known.${userId}.${spaceId}`;

const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, keys: readonly NavKey[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(keys));
  } catch {
    // Private mode: no dot, nothing lost.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * Which of `current` (the sections the account may open now) this browser
 * has not shown before. `enabled` is false for an owner in their own space
 * and in a "View as" preview: there is nothing newly granted to point at.
 */
export function useNewlyGranted(
  userId: string,
  spaceId: string,
  current: readonly NavKey[],
  enabled: boolean,
): { fresh: ReadonlySet<NavKey>; markSeen: (key: NavKey) => void } {
  const key = storageKey(userId, spaceId);
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  // null = this browser has never drawn this menu; [] = drawn, nothing known (never stored that way).
  const known = useMemo(() => (raw === null ? null : parseNavKeys(raw)), [raw]);
  const currentKey = current.join(",");

  useEffect(() => {
    if (!enabled || known !== null || current.length === 0) return;
    // The first paint: remember the menu as it is, point at nothing.
    write(key, current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `current` by its content, not its identity
  }, [enabled, known, currentKey, key]);

  const fresh = useMemo(() => {
    return new Set(enabled ? newlyGranted(known, current) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `current` by its content
  }, [enabled, known, currentKey]);

  const markSeen = useCallback(
    (entry: NavKey) => {
      if (!enabled || known === null || known.includes(entry)) return;
      write(key, [...known, entry]);
    },
    [enabled, known, key],
  );

  return { fresh, markSeen };
}

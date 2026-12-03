"use client";

import { useSyncExternalStore } from "react";
import type { NavKey } from "../nav-items";
import {
  addVisit,
  parseVisits,
  sectionOfHref,
  targetId,
  WARM_HOLD_MS,
  WARM_MAX,
  type Visits,
  type WarmTarget,
} from "./prefetch-logic";

/**
 * The things being read ahead right now (35.1). Pointing at a menu item, a
 * deal card or a note asks for its data; PrefetchHost mounts a warmer for it
 * that runs the same queries the screen will run, so by the click they are
 * in the query cache. A warmer leaves after WARM_HOLD_MS; the data stays.
 */
type Entry = { target: WarmTarget; until: number };

let entries: Entry[] = [];
let snapshot: WarmTarget[] = [];
const listeners = new Set<() => void>();
let sweep: ReturnType<typeof setTimeout> | null = null;

function emit() {
  snapshot = entries.map((entry) => entry.target);
  for (const listener of listeners) listener();
}

function scheduleSweep() {
  if (sweep || entries.length === 0) return;
  const next = Math.min(...entries.map((entry) => entry.until)) - Date.now();
  sweep = setTimeout(
    () => {
      sweep = null;
      const now = Date.now();
      const kept = entries.filter((entry) => entry.until > now);
      if (kept.length !== entries.length) {
        entries = kept;
        emit();
      }
      scheduleSweep();
    },
    Math.max(next, 50),
  );
}

export function warm(target: WarmTarget) {
  const id = targetId(target);
  const until = Date.now() + WARM_HOLD_MS;
  const existing = entries.find((entry) => targetId(entry.target) === id);
  if (existing) {
    existing.until = until;
    return;
  }
  entries = [...entries, { target, until }].slice(-WARM_MAX);
  emit();
  scheduleSweep();
}

/** Pointing at (or touching, or tabbing to) a menu link. */
export function warmHref(href: string) {
  const key = sectionOfHref(href);
  if (key) warm({ kind: "section", key });
}

export function useWarmTargets(): WarmTarget[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
    () => EMPTY,
  );
}

const EMPTY: WarmTarget[] = [];

const VISITS_KEY = "gradus.nav.visits";

export function readVisits(): Visits {
  try {
    return parseVisits(window.localStorage.getItem(VISITS_KEY));
  } catch {
    return {};
  }
}

/** A section opened through the menu, counted on this device for the start-up read-ahead. */
export function recordVisit(href: string) {
  const key: NavKey | null = sectionOfHref(href);
  if (!key) return;
  try {
    window.localStorage.setItem(VISITS_KEY, JSON.stringify(addVisit(readVisits(), key)));
  } catch {
    // Private mode or a full storage: nothing is counted, nothing breaks.
  }
}

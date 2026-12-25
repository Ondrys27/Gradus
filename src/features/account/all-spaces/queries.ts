"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { dayRangeToInstants } from "@/features/calendar/calendar-logic";
import type { IsoDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { useSession } from "../queries";
import { eachSpace, loadSpaceEvents, loadSpaceTasks, type SpaceRef } from "./data";
import {
  HIDDEN_SPACES_KEY,
  openInSpaceHref,
  parseHiddenSpaces,
  shownSpaces,
  spaceTones,
  toggleHidden,
} from "./logic";

/** "All companies" is on (36.6). */
export function useAllSpaces(): boolean {
  return Boolean(useSession().allSpaces);
}

// The filter "Companies" lives on this device and is shared by every view and tab.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === HIDDEN_SPACES_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
function readHidden(): string {
  try {
    return window.localStorage.getItem(HIDDEN_SPACES_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * The companies of the account with the filter applied, their colours and
 * the toggle of one company. Until the device is read (server, first paint)
 * every company is ticked.
 */
export function useSpaceFilter() {
  const { spaces } = useSession();
  const raw = useSyncExternalStore(subscribe, readHidden, () => "");
  const hidden = useMemo(() => parseHiddenSpaces(raw), [raw]);
  const shown = useMemo(() => shownSpaces(spaces, hidden), [spaces, hidden]);
  const tones = useMemo(() => spaceTones(spaces), [spaces]);
  const toggle = useCallback(
    (spaceId: string) => {
      const next = toggleHidden(spaces, hidden, spaceId);
      try {
        window.localStorage.setItem(HIDDEN_SPACES_KEY, JSON.stringify(next));
      } catch {
        // Private mode: the filter holds until the page is left.
      }
      listeners.forEach((listener) => listener());
    },
    [spaces, hidden],
  );
  const isShown = useCallback(
    (spaceId: string) => shown.some((space) => space.spaceId === spaceId),
    [shown],
  );
  return { spaces, shown, isShown, tones, toggle };
}

function refs(spaces: readonly { spaceId: string; role: "owner" | "worker"; workerId: string | null }[]): SpaceRef[] {
  return spaces.map(({ spaceId, role, workerId }) => ({ spaceId, role, workerId }));
}

export const allSpacesKeys = {
  all: (userId: string) => ["allSpaces", userId] as const,
  tasks: (userId: string, spaces: readonly string[]) => ["allSpaces", userId, "tasks", spaces] as const,
  events: (userId: string, from: string, to: string, spaces: readonly string[]) =>
    ["allSpaces", userId, "events", from, to, spaces] as const,
};

/** The person's open tasks of every shown company, each read in its own company. */
export function useAllSpacesTasks(enabled = true) {
  const { user } = useSession();
  const { shown } = useSpaceFilter();
  const ids = shown.map((space) => space.spaceId);
  return useQuery({
    queryKey: allSpacesKeys.tasks(user.id, ids),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => eachSpace(refs(shown), (space) => loadSpaceTasks(createClient(), space, user.id)),
  });
}

/** Events of every shown company in the shown days, each read in its own company. */
export function useAllSpacesEvents(firstDay: IsoDate, lastDay: IsoDate, timeZone: string, enabled = true) {
  const { user } = useSession();
  const { shown } = useSpaceFilter();
  const ids = shown.map((space) => space.spaceId);
  const { from, to } = dayRangeToInstants(firstDay, lastDay, timeZone);
  return useQuery({
    queryKey: allSpacesKeys.events(user.id, from, to, ids),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => eachSpace(refs(shown), (space) => loadSpaceEvents(createClient(), space, from, to)),
  });
}

/**
 * Opens a record of one company: the company's link switches into it (and
 * ends "All companies"), then its page. A full load, like every switch.
 */
export function openInSpace(space: string, path: string) {
  window.location.assign(openInSpaceHref(space, path));
}

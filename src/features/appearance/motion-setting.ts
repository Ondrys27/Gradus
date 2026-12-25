"use client";

import { createContext, createElement, useCallback, useContext, useEffect, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession, useUpdateSettings, useUserSettings } from "@/features/account/queries";
import { track } from "@/lib/analytics/client";
import {
  applyMotionLevel,
  chosenMotionLevel,
  isMotionLevel,
  MOTION_COOKIE,
  settingsMotionLevel,
  type MotionLevel,
} from "@/lib/motion-preference";

/**
 * Settings → Appearance → Motion (35.2): the person's choice of how much the
 * app moves. Kept in `user_settings.motion_level` through `/api/motion`
 * (until the migration is applied the server does not store it, see the
 * route), mirrored in `animations_enabled` (true = full) for the celebrations
 * and older readers, copied to localStorage for this device and to the cookie
 * the server paints the first HTML with (`data-motion` on <html>, and whether
 * the start of the app plays).
 */

const COOKIE_MAX_AGE = 365 * 24 * 3600;
const localKey = (userId: string) => `gradus.motion.${userId}`;

export function readLocalMotion(userId: string): MotionLevel | null {
  try {
    const raw = window.localStorage.getItem(localKey(userId));
    return isMotionLevel(raw) ? raw : null;
  } catch {
    return null;
  }
}

function writeLocal(userId: string, level: MotionLevel) {
  try {
    window.localStorage.setItem(localKey(userId), level);
  } catch {
    // Private mode: the database keeps it.
  }
  document.cookie = `${MOTION_COOKIE}=${level}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax`;
}

export const motionKey = (userId: string) => ["account", userId, "motion"] as const;

/**
 * The level the server painted the page with (the cookie, else the account's
 * settings; (app)/layout.tsx). The first render in the browser starts from
 * it too: this device's copy in localStorage is not on the server, and a
 * choice that differs from it (the settings page after a reload) broke the
 * hydration of the page.
 */
const PaintedMotion = createContext<MotionLevel | null>(null);

export function PaintedMotionProvider({ level, children }: { level: MotionLevel; children: ReactNode }) {
  return createElement(PaintedMotion.Provider, { value: level }, children);
}

/**
 * The chosen level: the database once it stores it, this device's copy
 * before that, the old switch "Animations" when there is neither; the level
 * the page was painted with until the first answer. Applied to the page as
 * soon as it is known.
 */
export function useMotionSetting(): { level: MotionLevel; setLevel: (level: MotionLevel) => void } {
  const { user } = useSession();
  const settings = useUserSettings();
  const queryClient = useQueryClient();
  const updateSettings = useUpdateSettings();
  const painted = useContext(PaintedMotion);
  const fallback = painted ?? settingsMotionLevel(settings);

  const { data } = useQuery({
    queryKey: motionKey(user.id),
    queryFn: async (): Promise<MotionLevel> => {
      const response = await fetch("/api/motion", { cache: "no-store" }).catch(() => null);
      const stored = response?.ok
        ? ((await response.json().catch(() => null)) as { level?: unknown; stored?: boolean } | null)
        : null;
      if (stored?.stored && isMotionLevel(stored.level)) {
        writeLocal(user.id, stored.level);
        return stored.level;
      }
      return readLocalMotion(user.id) ?? fallback;
    },
    // Until the answer comes, the level the page was painted with (the same
    // on the server and in the browser); the server corrects it quietly.
    staleTime: 5 * 60_000,
  });

  const level = data ?? fallback;
  useEffect(() => {
    applyMotionLevel(level);
  }, [level]);

  const { mutate } = useMutation({
    mutationFn: async (next: MotionLevel) => {
      const response = await fetch("/api/motion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: next }),
      }).catch(() => null);
      return response?.ok ?? false;
    },
  });

  const setLevel = useCallback(
    (next: MotionLevel) => {
      if (next === chosenMotionLevel() && next === level) return;
      writeLocal(user.id, next);
      const key = motionKey(user.id);
      queryClient.setQueryData(key, next);
      // A read of /api/motion still on its way would answer with the level
      // from before this choice and put it back; cancelling reverts the query
      // a tick later, so the choice is written again once that is done.
      void queryClient.cancelQueries({ queryKey: key }).then(() => queryClient.setQueryData(key, next));
      applyMotionLevel(next);
      mutate(next);
      // The mirror for the celebrations and the metric "animations".
      if (settings.animations_enabled !== (next === "full")) {
        updateSettings.mutate({ animations_enabled: next === "full" });
      }
      track("settings_changed", { setting: "motion", value: next });
    },
    [level, user.id, queryClient, mutate, settings.animations_enabled, updateSettings],
  );

  return { level, setLevel };
}

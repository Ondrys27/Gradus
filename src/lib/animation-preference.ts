"use client";

import { applyMotionLevel, isMotionFull, resetMotionPreference, useMotionLevel } from "./motion-preference";

/**
 * Whether the big moments (confetti, the card of a celebration, Grady's
 * flourishes) may play. Since 35.2 this is the level of motion
 * (motion-preference.ts): only "full" plays them; "subtle" and "off", by
 * choice or from the OS, do not. Kept for its callers; `animations_enabled`
 * in user_settings mirrors the level (true = full).
 */
export function isAnimationsEnabled(): boolean {
  return typeof window === "undefined" ? true : isMotionFull();
}

/** The old switch: on = full, off = subtle. The level itself is set by motion-setting.ts. */
export function applyAnimationsEnabled(enabled: boolean) {
  applyMotionLevel(enabled ? "full" : "reduced");
}

export function resetAnimationsPreference() {
  resetMotionPreference();
}

export function useAnimationsEnabled(): boolean {
  return useMotionLevel() === "full";
}

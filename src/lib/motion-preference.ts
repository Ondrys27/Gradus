"use client";

import { useSyncExternalStore } from "react";
import { effectiveMotionLevel, type MotionLevel } from "./motion-level";

export {
  effectiveMotionLevel,
  isMotionLevel,
  MOTION_COOKIE,
  MOTION_LEVELS,
  settingsMotionLevel,
  START_COOKIE,
  type MotionLevel,
} from "./motion-level";

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * How much the app moves (35.2), mirrored from `user_settings.motion_level`
 * (the source of truth, read through motion-setting.ts) so CSS, Framer Motion
 * and code outside React agree:
 *  - `full`: the start with the mark, pages assembling from their skeleton,
 *    numbers counting, the whole language of motion.ts,
 *  - `reduced`: only fades and small motion (a press, a hover, a tick); no
 *    start, no assembly, no counting. The OS's "reduce motion" lowers `full`
 *    to this by itself,
 *  - `off`: nothing moves.
 * The effective level is on `<html data-motion>` for the stylesheet; the
 * showcase stage (27.4) always plays in full, so the videos show the motion.
 * Sign-out resets it.
 */
const listeners = new Set<() => void>();
let chosen: MotionLevel = "full";
let osReduced = false;
let showcase = false;
let osWatched = false;

function effective(): MotionLevel {
  return effectiveMotionLevel(chosen, { osReduced, showcase });
}

function paint() {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.motion = effective();
}

function emit() {
  paint();
  for (const listener of listeners) listener();
}

function watchOs() {
  if (osWatched || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  osWatched = true;
  const list = window.matchMedia(REDUCED_MOTION_QUERY);
  osReduced = list.matches;
  showcase = document.documentElement.hasAttribute("data-showcase");
  list.addEventListener("change", () => {
    osReduced = list.matches;
    emit();
  });
}

/** The effective level right now (full on the server, where nothing moves anyway). */
export function motionLevel(): MotionLevel {
  if (typeof window === "undefined") return "full";
  watchOs();
  return effective();
}

/** The person's own choice, before the OS and the showcase have their say. */
export function chosenMotionLevel(): MotionLevel {
  return chosen;
}

export function applyMotionLevel(level: MotionLevel) {
  watchOs();
  if (chosen === level) {
    paint();
    return;
  }
  chosen = level;
  emit();
}

/** The showcase stage (27.4) plays in full whatever the account says. */
export function applyMotionShowcase(on: boolean) {
  if (showcase === on) return;
  showcase = on;
  emit();
}

export function resetMotionPreference() {
  applyMotionLevel("full");
}

function subscribe(listener: () => void) {
  watchOs();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The effective level, live. `full` on the server and during hydration. */
export function useMotionLevel(): MotionLevel {
  return useSyncExternalStore(subscribe, motionLevel, () => "full");
}

/** True when the start, the assembly and the counting are off (reduced or off, by choice or by the OS). */
export function useMotionReduced(): boolean {
  return useMotionLevel() !== "full";
}

/** Whether the big moments (confetti, the card of a celebration) may play: only in full. */
export function isMotionFull(): boolean {
  return motionLevel() === "full";
}

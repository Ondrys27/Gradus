"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MARK } from "@/components/brand/logo-geometry";
import { whenContentHydrated } from "@/lib/content-hydrated";
import { APP_START_MS, EASE_CSS, MOTION_MS } from "@/lib/motion";
import { START_COOKIE } from "@/lib/motion-level";
import { motionLevel } from "@/lib/motion-preference";

/**
 * The start of the app (35.2): a plate in the canvas colour over the page,
 * the mark in the middle. Its three steps rise one after another; the mark
 * flies to its place in the menu (the rail, the bar of a phone, the
 * administration: whichever `[data-start-target]` is on screen) while the
 * plate fades away from the page, which already stands underneath. The
 * server renders the plate when the start is due (no cookie from the last
 * half hour, motion in full), so there is no flash before it.
 *
 * Only `transform` and `opacity` move, as CSS transitions the compositor
 * plays on its own: the page hydrating underneath can keep the main thread
 * busy without a single frame of the start dropping. (The circle of 35.2 was
 * a `clip-path` recomputed and repainted over the whole screen in every
 * frame, exactly while the page hydrated: it stuttered.)
 *
 * As long as needed, never longer: the mark flies as soon as the page under
 * the plate has hydrated (from 300 ms on), at the latest after the steps have
 * risen plus a short hold; the whole thing stays within `MOTION_MS.appStart`.
 * The plate takes no clicks (pointer-events: none) and a click, a key or a
 * hidden tab ends it at once. The frames of the flight are counted: a device
 * that could not keep up is noted for motion-sync.tsx, which then offers the
 * subtle level once.
 */

export const START_COOKIE_MAX_AGE_S = APP_START_MS.replayAfter / 1000;
/** The mark on the plate, in px of height. */
const PLATE_MARK_HEIGHT = 72;
/** The steps must have risen this much before the mark may fly. */
const MIN_RISE_MS = 300;
/** Frames per second under which the device is noted as weak. */
export const WEAK_FPS = 40;
export const WEAK_DEVICE_KEY = "gradus.motion.weak";

type Phase = "rise" | "fly" | "done";

/** The plate starts to fade this share of the flight after the mark took off. */
export const REVEAL_DELAY_SHARE = 0.25;

/** The box of the three steps inside a `[data-start-target]` (a lockup is wider than the mark). */
export function markBox(rect: { left: number; top: number; height: number }): {
  cx: number;
  cy: number;
  height: number;
} {
  const width = rect.height * (MARK.width / MARK.height);
  return { cx: rect.left + width / 2, cy: rect.top + rect.height / 2, height: rect.height };
}

/** The transform that carries the plate's mark (centred, `fromHeight` tall) onto the target. */
export function flightTo(
  target: { cx: number; cy: number; height: number },
  viewport: { width: number; height: number },
  fromHeight: number,
): string {
  const dx = target.cx - viewport.width / 2;
  const dy = target.cy - viewport.height / 2;
  const scale = target.height / fromHeight;
  return `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${scale.toFixed(4)})`;
}

/**
 * Frames per second of the start from the times of its frames, by the median
 * gap between them: a device that cannot keep up drops every frame, while a
 * few stalls (a screenshot, a tab in the background, a burst of hydration)
 * only lengthen some gaps and do not count. 60 when there is too little to say.
 */
export function typicalFps(frameTimes: number[]): number {
  if (frameTimes.length < 5) return 60;
  const gaps = frameTimes.slice(1).map((time, index) => time - frameTimes[index]).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  return median > 0 ? 1000 / median : 60;
}

/** The flight and the fade never shrink below this share of their length. */
export const MIN_BEAT_SHARE = 0.5;

/**
 * The flight and the fade (ms) that still fit in `remainingMs`, the time
 * left of `MOTION_MS.appStart` since the plate was first painted: in full
 * when there is room, shorter in proportion (never below half) when the
 * page came late, so the whole start stays within its 1.1 s.
 */
export function startBeats(remainingMs: number): { fly: number; reveal: number } {
  const full = APP_START_MS.fly + APP_START_MS.reveal;
  const share = Math.min(1, Math.max(MIN_BEAT_SHARE, remainingMs / full));
  return { fly: Math.round(APP_START_MS.fly * share), reveal: Math.round(APP_START_MS.reveal * share) };
}

/** When the plate was first on screen: the first paint of the document (the server draws it). */
function platePaintedAt(fallback: number): number {
  const paint = performance.getEntriesByType?.("paint").find((entry) => entry.name === "first-paint");
  return paint ? Math.min(paint.startTime, fallback) : fallback;
}

export function writeStartCookie() {
  document.cookie = `${START_COOKIE}=1; path=/; max-age=${START_COOKIE_MAX_AGE_S}; samesite=lax`;
}

export function clearStartCookie() {
  document.cookie = `${START_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

function visibleTarget(): { cx: number; cy: number; height: number } | null {
  const targets = document.querySelectorAll<HTMLElement>("[data-start-target]");
  for (const element of targets) {
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return markBox(rect);
  }
  return null;
}

export function AppStart() {
  const [phase, setPhase] = useState<Phase>("rise");
  const mark = useRef<HTMLDivElement>(null);
  const flight = useRef<string | null>(null);
  const beats = useRef<{ fly: number; reveal: number }>({ fly: APP_START_MS.fly, reveal: APP_START_MS.reveal });

  useEffect(() => {
    writeStartCookie();
    // The server only knows the chosen level; the OS's "reduce motion" lowers
    // it here (the stylesheet already hides the plate): no start, and the
    // mark of the menu must not wait hidden for a flight that never comes.
    if (motionLevel() !== "full") {
      setPhase("done");
      return;
    }
    const root = document.documentElement;
    root.dataset.appStartHide = "";
    const mountedAt = performance.now();
    const deadline = platePaintedAt(mountedAt) + MOTION_MS.appStart;
    let cancelled = false;
    let timer: number | null = null;
    const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
    // Frames while the start moves, by requestAnimationFrame: the transitions
    // themselves run on the compositor, so this only says whether the device
    // keeps up, it draws nothing.
    const frameTimes: number[] = [];
    let frame: number | null = null;

    const finish = () => {
      if (cancelled) return;
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      if (frame !== null) window.cancelAnimationFrame(frame);
      delete root.dataset.appStartHide;
      setPhase("done");
    };

    const countFrames = () => {
      frameTimes.push(performance.now());
      frame = window.requestAnimationFrame(countFrames);
    };

    const end = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      if (typicalFps(frameTimes) < WEAK_FPS) {
        try {
          window.localStorage.setItem(WEAK_DEVICE_KEY, String(Date.now()));
        } catch {
          // Private mode: no note, no offer.
        }
      }
      finish();
    };

    const fly = () => {
      if (cancelled) return;
      // A page that came late shortens the rest; nothing ever waits longer.
      beats.current = startBeats(deadline - performance.now());
      const { fly: flyMs, reveal: revealMs } = beats.current;
      const fadeFrom = Math.round(flyMs * REVEAL_DELAY_SHARE);
      const target = visibleTarget();
      const markNode = mark.current;
      if (target && markNode) {
        flight.current = flightTo(target, viewport(), PLATE_MARK_HEIGHT);
      } else if (markNode) {
        // Nowhere to land (a page without the menu): the mark leaves with the plate.
        markNode.style.transition = `opacity ${revealMs}ms ${EASE_CSS.standard} ${fadeFrom}ms`;
        markNode.style.opacity = "0";
      }
      setPhase("fly");
      frame = window.requestAnimationFrame(countFrames);
      // Landed: the menu's own mark takes over on the very spot.
      timer = window.setTimeout(() => {
        if (cancelled) return;
        delete root.dataset.appStartHide;
        if (markNode && flight.current) markNode.style.visibility = "hidden";
        timer = window.setTimeout(end, Math.max(0, fadeFrom + revealMs - flyMs));
      }, flyMs);
    };

    // The steps have risen and the page is there (or the hold has run out).
    const riseEnd = APP_START_MS.stepRise + 2 * APP_START_MS.stepDelay;
    let flown = false;
    const flyAt = (at: number) => {
      if (flown || cancelled) return;
      flown = true;
      const wait = Math.max(0, at - (performance.now() - mountedAt));
      timer = window.setTimeout(fly, wait);
    };
    void whenContentHydrated().then(() => {
      const since = performance.now() - mountedAt;
      flyAt(Math.max(MIN_RISE_MS, since));
    });
    const hold = window.setTimeout(() => flyAt(riseEnd + APP_START_MS.maxHold), riseEnd + APP_START_MS.maxHold);

    // Never in the way: a click, a key or a tab left behind ends the start.
    const onInput = () => finish();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") finish();
    };
    window.addEventListener("pointerdown", onInput, true);
    window.addEventListener("keydown", onInput, true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(hold);
      window.removeEventListener("pointerdown", onInput, true);
      window.removeEventListener("keydown", onInput, true);
      document.removeEventListener("visibilitychange", onVisibility);
      finish();
    };
  }, []);

  if (phase === "done") return null;

  const style = {
    "--start-rise": `${APP_START_MS.stepRise}ms`,
    "--start-step": `${APP_START_MS.stepDelay}ms`,
    // Set by the effect just before the phase that draws the flight.
    "--start-fly": `${beats.current.fly}ms`,
    "--start-reveal": `${beats.current.reveal}ms`,
    "--start-reveal-delay": `${Math.round(beats.current.fly * REVEAL_DELAY_SHARE)}ms`,
  } as CSSProperties;
  const markStyle: CSSProperties =
    phase !== "rise" && flight.current ? { transform: flight.current } : {};

  return (
    <div data-app-start={phase} aria-hidden style={style} data-testid="app-start">
      <div data-start-plate="" />
      <div ref={mark} data-start-mark="" style={markStyle}>
        <svg
          viewBox={`0 0 ${MARK.width} ${MARK.height}`}
          style={{ height: PLATE_MARK_HEIGHT, aspectRatio: `${MARK.width} / ${MARK.height}` }}
          className="block w-auto"
          focusable="false"
        >
          <defs>
            <linearGradient
              id="app-start-gradient"
              gradientUnits="userSpaceOnUse"
              x1={MARK.gradient.x1}
              y1={MARK.gradient.y1}
              x2={MARK.gradient.x2}
              y2={MARK.gradient.y2}
            >
              <stop offset="0" style={{ stopColor: "var(--color-logo-violet)" }} />
              <stop offset="1" style={{ stopColor: "var(--color-logo-teal)" }} />
            </linearGradient>
          </defs>
          {MARK.bars.map((bar, index) => (
            <rect
              key={bar.y}
              x={bar.x}
              y={bar.y}
              width={MARK.bar.width}
              height={MARK.bar.height}
              rx={MARK.bar.radius}
              style={{ "--step-i": index } as CSSProperties}
              className={
                bar.fill === "violet" ? "fill-logo-violet" : bar.fill === "teal" ? "fill-logo-teal" : undefined
              }
              fill={bar.fill === "gradient" ? "url(#app-start-gradient)" : undefined}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

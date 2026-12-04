"use client";

import { MOTION_MS } from "@/lib/motion";
import { motionLevel } from "@/lib/motion-preference";

/**
 * A change of section through the View Transitions API (35.2), where the
 * browser has it: the old <main> is snapshotted, the navigation runs, and
 * once the new page (usually its skeleton, in a few frames) is committed the
 * browser crosses the two snapshots with the animations of globals.css
 * (→ Motion). The menu, the top bar and the bottom bar are their own groups
 * and stay put. The browser freezes input while it waits for the new state,
 * so the wait is capped at `MOTION_MS.fast`: a page not there by then arrives
 * under the fade instead. Without the API the stylesheet fades the page root
 * while `data-navigating` is on (nav-pending.ts); `data-vt` on <html> tells
 * it which of the two is playing.
 */

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => {
    finished: Promise<void>;
    ready?: Promise<void>;
    updateCallbackDone?: Promise<void>;
  };
};

export const VT_WAIT_MS = MOTION_MS.fast;

let running = 0;

export function supportsViewTransitions(): boolean {
  return (
    typeof document !== "undefined" &&
    typeof (document as ViewTransitionDocument).startViewTransition === "function"
  );
}

/** How often the wait looks whether the new page is in. */
const POLL_MS = 8;

/**
 * Resolves once `settled()` is true, or after `ms`. Looked at with timers,
 * never requestAnimationFrame: the browser holds rendering while a view
 * transition waits for its DOM update, so a frame callback would never run
 * and the transition would end in "DOM update timed out".
 */
export function waitUntil(settled: () => boolean, ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (settled()) return resolve();
    const deadline = Date.now() + ms;
    const tick = () => {
      if (settled() || Date.now() >= deadline) return resolve();
      setTimeout(tick, POLL_MS);
    };
    setTimeout(tick, POLL_MS);
  });
}

/**
 * Runs `navigate` inside a view transition and holds the old picture until
 * `settled()` says the new page is in (or `VT_WAIT_MS` have passed). Returns
 * false (and runs nothing) when the browser cannot, or motion is off: the
 * caller navigates as usual.
 */
export function sectionTransition(
  navigate: () => void,
  settled: () => boolean,
  direction: "forward" | "back" = "forward",
): boolean {
  if (!supportsViewTransitions() || motionLevel() === "off") return false;
  const root = document.documentElement;
  const doc = document as ViewTransitionDocument;
  running += 1;
  root.dataset.vt = "";
  root.dataset.vtDirection = direction;
  const transition = doc.startViewTransition!(() => {
    navigate();
    return waitUntil(settled, VT_WAIT_MS);
  });
  // A skipped transition (a second click, a tab left) rejects these; none of it is an error.
  transition.ready?.catch(() => undefined);
  transition.updateCallbackDone?.catch(() => undefined);
  transition.finished
    .catch(() => undefined)
    .then(() => {
      running -= 1;
      if (running > 0) return;
      delete root.dataset.vt;
      delete root.dataset.vtDirection;
    });
  return true;
}

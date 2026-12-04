"use client";

import { useCallback } from "react";

/**
 * A detail grows out of the element that was clicked and shrinks back into
 * it (35.2). The last pointer press on the page is remembered (one listener,
 * installed once); a dialog that opens within a second of it sets its
 * `transform-origin` to that point, so the scale of its entrance and exit
 * (`data-starting-style` / `data-ending-style` of Base UI) starts and ends
 * there. A dialog opened from the keyboard, or long after a press, grows
 * from its centre as before.
 */

/** A press this old no longer explains a dialog that opens now. */
export const ORIGIN_MAX_AGE_MS = 1000;

let last: { x: number; y: number; at: number } | null = null;
let listening = false;

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener(
    "pointerdown",
    (event) => {
      last = { x: event.clientX, y: event.clientY, at: performance.now() };
    },
    { capture: true, passive: true },
  );
}

/** The last press, if it is recent; for the origin of what opens now. */
export function recentPress(now = performance.now()): { x: number; y: number } | null {
  if (!last || now - last.at > ORIGIN_MAX_AGE_MS) return null;
  return { x: last.x, y: last.y };
}

/** The `transform-origin` of `box` for a growth from `point`, clamped to the box. */
export function originWithin(
  point: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number },
): string {
  const x = Math.min(Math.max(point.x - box.left, 0), box.width);
  const y = Math.min(Math.max(point.y - box.top, 0), box.height);
  return `${Math.round(x)}px ${Math.round(y)}px`;
}

/** A ref for the popup of a dialog: sets its transform-origin when it mounts. */
export function useGrowOrigin(): (node: HTMLElement | null) => void {
  listen();
  return useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const press = recentPress();
    if (!press) {
      node.style.transformOrigin = "";
      return;
    }
    const box = node.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    node.style.transformOrigin = originWithin(press, box);
  }, []);
}

"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  restoreTarget,
  SCROLL_RESTORE_WINDOW_MS,
  scrollKeyOf,
  type ScrollMark,
} from "./scroll-memory-logic";

/** Kept for the life of the tab, like the router's own cache. */
const marks = new Map<string, ScrollMark>();

/**
 * Remembers how far down each section was and, coming back to it through the
 * menu, puts the page there again (35.1). Anything the person does with the
 * page meanwhile (a wheel, a touch, a key) wins and ends the restoring;
 * back and forward in the browser are left to the browser.
 */
export function ScrollMemory() {
  const pathname = usePathname();
  const key = scrollKeyOf(pathname);
  const current = useRef(key);
  const fromHistory = useRef(false);

  useEffect(() => {
    let frame = 0;
    const save = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        // The address of the moment: when the page changes, the browser's
        // scroll event of the new page's top must not land on the old one.
        marks.set(scrollKeyOf(window.location.pathname), { y: window.scrollY, at: Date.now() });
      });
    };
    const onPop = () => {
      fromHistory.current = true;
    };
    window.addEventListener("scroll", save, { passive: true });
    window.addEventListener("popstate", onPop);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", save);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  // Read in the commit itself, before the new page's own scroll events can overwrite the mark.
  useLayoutEffect(() => {
    if (current.current === key) return;
    current.current = key;
    const viaHistory = fromHistory.current;
    fromHistory.current = false;
    const target = viaHistory ? null : restoreTarget(marks.get(key), Date.now());
    // Next.js scrolled the new page to the top; the mark stays until the person scrolls.
    if (target === null) return;
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const inputs = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    for (const input of inputs) window.addEventListener(input, stop, { passive: true, capture: true });
    const until = performance.now() + SCROLL_RESTORE_WINDOW_MS;
    let frame = requestAnimationFrame(function step() {
      if (stopped) return;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      if (room >= target) {
        window.scrollTo({ top: target, behavior: "instant" });
        return;
      }
      if (performance.now() < until) frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const input of inputs) window.removeEventListener(input, stop, { capture: true });
    };
  }, [key]);

  return null;
}

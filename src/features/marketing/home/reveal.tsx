"use client";

import { createElement, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { isMotionFull } from "@/lib/motion-preference";

type RevealTag = "div" | "section" | "ul" | "figure";

/**
 * Something that rises once when it comes on screen (38.5). The element is
 * in the HTML and visible from the first paint; only after hydration, and
 * only while it is still below the fold, it is armed (hidden) and shown
 * when it arrives. What is already on screen never blinks, and with reduced
 * motion nothing happens. The motion itself is CSS (`[data-web-reveal]` in
 * globals.css); children marked `data-web-step` with `--reveal-i` follow in turn.
 */
export function Reveal({
  as = "div",
  children,
  className,
  style,
}: {
  as?: RevealTag;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !isMotionFull() || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) {
          // Armed before: play. Seen at once: leave it as it is.
          if (element.dataset.webReveal === "armed") element.dataset.webReveal = "shown";
          observer.disconnect();
        } else if (!element.dataset.webReveal) {
          element.dataset.webReveal = "armed";
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return createElement(as, { ref, className, style }, children);
}

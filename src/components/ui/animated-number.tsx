"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { animate } from "framer-motion";
import { formatNumber, type NumberFormat } from "@/lib/format";
import { EASE, MOTION_S } from "@/lib/motion";
import { useMotionReduced } from "@/lib/motion-preference";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";

type CountUpProps = {
  value: number;
  format?: NumberFormat;
  /** Seconds of the first count; a later change takes the shorter `MOTION_S.slow`. */
  duration?: number;
  /** Where the first count starts (0 by default; the old value when the tile knows it). */
  from?: number;
  /**
   * The text for a value, when `formatNumber` with `format` is not the one
   * (a metric of the administration, a price in a given currency). Called at
   * every step, so the unit and the separators stand still while the digits move.
   */
  render?: (value: number) => string;
  className?: string;
  style?: CSSProperties;
};

/** A value shown as a counter never shows more digits than the number itself has. */
export function countStep(value: number, format?: NumberFormat): number {
  const decimals = format?.decimals ?? (Number.isInteger(value) ? 0 : 2);
  return decimals > 0 ? 1 / 10 ** decimals : 1;
}

/** The value a counter shows while it moves: snapped to the number's own steps. */
export function snapToStep(latest: number, step: number): number {
  if (step >= 1) return Math.round(latest);
  return Math.round(latest / step) * step;
}

/**
 * A number that counts to its value (35.2): from zero (or `from`) when it
 * first appears on screen, in `--motion-count`, and from the old value to the
 * new one when the data change. Tabular figures, formatted with the person's
 * own format at every step, so a currency or a thousands separator never
 * jumps. Screen readers get the final value at once. Does not count again on
 * a re-render with the same value; with reduced motion it shows the value.
 */
export function CountUp({ value, format, duration = MOTION_S.count, from, render, className, style }: CountUpProps) {
  const reduceMotion = useMotionReduced();
  const settings = useFormatSettings();
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(() => from ?? 0);
  const current = useRef(from ?? 0);
  const [seen, setSeen] = useState(false);
  const firstRun = useRef(true);

  // The count starts when the number is on screen, not somewhere below the fold.
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // A format written inline is a new object on every render: the count depends
  // on what it says, so a re-render of the parent never restarts it.
  const formatKey = format ? JSON.stringify(format) : "";
  const step = countStep(value, format);

  useEffect(() => {
    if (!seen) return;
    if (reduceMotion || current.current === value) {
      current.current = value;
      setDisplay(value);
      firstRun.current = false;
      return;
    }
    const seconds = firstRun.current ? duration : Math.min(duration, MOTION_S.slow);
    firstRun.current = false;
    const controls = animate(current.current, value, {
      duration: seconds,
      ease: EASE.enter,
      onUpdate: (latest) => {
        current.current = latest;
        setDisplay(snapToStep(latest, step));
      },
      onComplete: () => {
        current.current = value;
        setDisplay(value);
      },
    });
    return () => controls.stop();
  }, [value, duration, reduceMotion, seen, step, formatKey]);

  const shown = seen && !reduceMotion ? display : value;
  const text = (n: number) => (render ? render(n) : formatNumber(n, format, settings));
  return (
    <span ref={ref} className={cn("tabular-nums", className)} style={style}>
      <span aria-hidden>{text(shown)}</span>
      <span className="sr-only">{text(value)}</span>
    </span>
  );
}

/** The name the tiles have used since the start; the same component. */
export const AnimatedNumber = CountUp;

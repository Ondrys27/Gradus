"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckIcon, SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Logo } from "@/components/layout/logo";
import { APP_NAME } from "@/lib/constants";
import { EASE, MOTION_S, SPRING, TRANSITION } from "@/lib/motion";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/** The dot's size, so a pulse stops at the end of the track rather than past it. */
const PULSE = 8;
/** A pulse crosses the track in one `count` and the next one leaves after this pause. */
const PULSE_GAP_S = 1.2;

/**
 * Gradus and the AI, joined by a line (36.9, 38.2): the picture of the step of the
 * first-login wizard, the dashboard card and Settings → Connected apps. Drawn
 * from the app's own tokens (no screenshot of Claude, nothing of theirs to go
 * stale). Before the connection, two pulses travel the line, one each way,
 * each crossing in one `count` beat (35.2: only transforms and opacity, the
 * loop is a repetition of one short motion); once connected the line turns
 * teal and a tick snaps into its middle. Reduced motion: the pulses stand
 * still and the tick only fades in.
 */
export function ClaudeLinkIllustration({
  connected,
  size = "md",
  partner,
  className,
}: {
  connected: boolean;
  size?: "sm" | "md";
  /** The other side's label; the generic "AI" when no client is named (38.2). */
  partner?: string;
  className?: string;
}) {
  const t = useTranslations("mcp.connect");
  const reduceMotion = useReducedMotionSafe();
  const track = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  // The pulses travel the measured track: translateX, never `left`.
  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    const measure = () => setWidth(element.offsetWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const tile = size === "sm" ? "size-11 rounded-xl" : "size-14 rounded-2xl";
  const glyph = size === "sm" ? "h-5" : "h-7";
  const distance = Math.max(0, width - PULSE);

  return (
    <div
      aria-hidden
      className={cn("flex w-full items-center gap-3", size === "sm" ? "max-w-xs" : "max-w-sm", className)}
    >
      <Side label={APP_NAME} tile={tile}>
        <Logo className={cn(glyph, "w-auto")} />
      </Side>

      <div ref={track} className="relative h-6 min-w-0 flex-1">
        {/* The line: faint before, the brand's colours flowing into teal once connected. */}
        <div
          className={cn(
            "absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full transition-colors duration-(--motion-slow) ease-(--ease-standard)",
            connected ? "bg-teal" : "bg-line-strong",
          )}
        />
        {!connected &&
          width > 0 &&
          [0, 1].map((index) => (
            <motion.span
              key={index}
              className={cn(
                "absolute top-1/2 left-0 block size-2 -translate-y-1/2 rounded-full",
                index === 0 ? "bg-violet shadow-glow" : "bg-teal",
              )}
              initial={false}
              animate={
                reduceMotion
                  ? { x: index === 0 ? distance / 3 : (distance * 2) / 3, opacity: 1 }
                  : {
                      x: index === 0 ? [0, distance] : [distance, 0],
                      opacity: [0, 1, 1, 0],
                    }
              }
              transition={
                reduceMotion
                  ? TRANSITION.none
                  : {
                      duration: MOTION_S.count,
                      ease: EASE.standard,
                      repeat: Infinity,
                      repeatDelay: PULSE_GAP_S,
                      delay: index === 0 ? 0 : (MOTION_S.count + PULSE_GAP_S) / 2,
                    }
              }
            />
          ))}
        <AnimatePresence>
          {connected && (
            <motion.span
              key="tick"
              className="absolute top-1/2 left-1/2 grid size-7 place-items-center rounded-full bg-teal text-canvas shadow-glow"
              initial={reduceMotion ? { opacity: 0, x: "-50%", y: "-50%" } : { opacity: 0, scale: 0.6, x: "-50%", y: "-50%" }}
              animate={{ opacity: 1, scale: 1, x: "-50%", y: "-50%" }}
              exit={{ opacity: 0, x: "-50%", y: "-50%" }}
              transition={reduceMotion ? TRANSITION.fast : SPRING.snap}
            >
              <CheckIcon className="size-4" strokeWidth={3} data-check-draw="" />
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <Side label={partner ?? t("partner")} tile={tile}>
        <SparklesIcon className={cn(glyph, "w-auto text-gold")} />
      </Side>
    </div>
  );
}

function Side({ label, tile, children }: { label: string; tile: string; children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <div
        className={cn(
          "grid place-items-center border border-line bg-canvas-deep shadow-[inset_0_1px_0_0_var(--color-line)]",
          tile,
        )}
      >
        {children}
      </div>
      <span className="text-[11px] font-medium text-ink-muted">{label}</span>
    </div>
  );
}

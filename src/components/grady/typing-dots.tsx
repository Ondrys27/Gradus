"use client";

import { motion } from "framer-motion";
import { CHAT_MS } from "@/lib/motion";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/**
 * Grady is writing (38.4): three teal dots in an assistant bubble. The same
 * bubble in the panel of the app and in the conversation on the website.
 */
export function TypingDots({
  label,
  className,
  announce = true,
}: {
  label: string;
  className?: string;
  /** False when a status outside the bubble says it (a busy log region keeps inner changes quiet). */
  announce?: boolean;
}) {
  const reduceMotion = useReducedMotionSafe();
  return (
    <div
      {...(announce ? { role: "status" } : { "aria-hidden": true })}
      className={cn(
        "flex items-center gap-1.5 self-start rounded-2xl rounded-tl-md border-l-[3px] border-teal bg-surface-hover px-4 py-3.5",
        className,
      )}
    >
      {/* Text, not aria-label: a status is read from its content when it appears. */}
      {announce && <span className="sr-only">{label}</span>}
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          aria-hidden
          className="size-2 rounded-full bg-teal"
          animate={reduceMotion ? { opacity: 0.8 } : { y: [0, -4, 0], opacity: [0.5, 1, 0.5] }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { duration: CHAT_MS.typingLoop / 1000, repeat: Infinity, ease: "easeInOut", delay: (index * CHAT_MS.typingStep) / 1000 }
          }
        />
      ))}
    </div>
  );
}

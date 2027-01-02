"use client";

import { motion } from "framer-motion";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/**
 * Grady is writing (38.4): three teal dots in an assistant bubble. The same
 * bubble in the panel of the app and in the conversation on the website.
 */
export function TypingDots({ label, className }: { label: string; className?: string }) {
  const reduceMotion = useReducedMotionSafe();
  return (
    <div
      role="status"
      aria-label={label}
      className={cn(
        "flex items-center gap-1.5 self-start rounded-2xl rounded-tl-md border-l-[3px] border-teal bg-surface-hover px-4 py-3.5",
        className,
      )}
    >
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          aria-hidden
          className="size-2 rounded-full bg-teal"
          animate={reduceMotion ? { opacity: 0.8 } : { y: [0, -4, 0], opacity: [0.5, 1, 0.5] }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { duration: 0.9, repeat: Infinity, ease: "easeInOut", delay: index * 0.15 }
          }
        />
      ))}
    </div>
  );
}

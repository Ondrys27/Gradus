"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { SPRING, TRANSITION } from "@/lib/motion";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

type Props<T extends string> = {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Ids of the panels the tabs control, one per option, so screen readers can follow. */
  panelId?: (value: T) => string;
  /** Passed to the tab row, for the guide (30.8). */
  "data-tutorial"?: string;
};

/**
 * Tabs as a pill row; 44 px tall targets on touch screens. On a phone five
 * tabs do not fit side by side, so the row scrolls sideways (no scrollbar)
 * rather than pushing the page wider (31.2). The chosen tab's background
 * glides to the new tab (35.2, the same spring as the menu).
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  panelId,
  "data-tutorial": tutorial,
}: Props<T>) {
  const pill = useId();
  const reduceMotion = useReducedMotionSafe();
  return (
    <div
      role="tablist"
      data-tutorial={tutorial}
      aria-label={label}
      className="flex w-full overflow-x-auto rounded-full border border-line p-0.5 [scrollbar-width:none] sm:w-fit [&::-webkit-scrollbar]:hidden"
    >
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          type="button"
          id={`tab-${option.value}`}
          aria-selected={value === option.value}
          aria-controls={panelId?.(option.value)}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative h-11 min-w-fit flex-1 cursor-pointer rounded-full px-4 text-sm font-medium whitespace-nowrap outline-none transition-colors duration-(--motion-fast) focus-visible:ring-3 focus-visible:ring-violet/40 sm:flex-none mouse:h-9",
            value === option.value ? "text-ink" : "text-ink-soft hover:text-ink",
          )}
        >
          {value === option.value && (
            <motion.span
              aria-hidden
              layoutId={pill}
              transition={reduceMotion ? TRANSITION.none : SPRING.drag}
              className="absolute inset-0 rounded-full bg-violet/20"
            />
          )}
          <span className="relative">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

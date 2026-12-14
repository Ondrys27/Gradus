import { cn } from "@/lib/utils";

type ProgressBarProps = {
  value: number;
  max?: number;
  /** Accessible name; the bar has no visible text of its own. */
  label: string;
  tone?: "progress" | "reward" | "danger";
  size?: "sm" | "md";
  className?: string;
};

const fills = {
  progress: "bg-linear-to-r from-violet to-teal",
  reward: "bg-linear-to-r from-gold/80 to-gold",
  danger: "bg-pink",
} as const;

/**
 * A bar that fills from the left when it first appears (35.2, `data-fill`
 * in globals.css) and glides to a new value afterwards; both on `transform`
 * only, so the fill is a scaled layer and the main thread is not involved.
 */
export function ProgressBar({
  value,
  max = 100,
  label,
  tone = "progress",
  size = "md",
  className,
}: ProgressBarProps) {
  const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn(
        "relative w-full overflow-hidden rounded-full bg-line/60",
        size === "sm" ? "h-1.5" : "h-2.5",
        className,
      )}
    >
      <div
        data-fill="x"
        className={cn(
          "relative h-full origin-left overflow-hidden rounded-full transition-transform duration-(--motion-count) ease-(--ease-enter)",
          fills[tone],
        )}
        style={{ transform: `scaleX(${ratio})` }}
      >
        {ratio > 0 && (
          <span className="absolute inset-y-0 left-0 w-1/3 animate-shimmer bg-linear-to-r from-transparent via-white/45 to-transparent motion-reduce:hidden" />
        )}
      </div>
    </div>
  );
}

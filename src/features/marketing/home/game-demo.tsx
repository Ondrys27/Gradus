"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, RotateCcwIcon, TrophyIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCelebration } from "@/components/celebration/celebration-provider";
import { useCelebrationOpen } from "@/components/celebration/celebration-state";
import { cn } from "@/lib/utils";

const TASKS = ["task1", "task2", "task3"] as const;
/** XP of a milestone of the path, as the celebration shows it. */
const MILESTONE_XP = 150;
/** From the tick to the celebration: the check draws first. */
const CELEBRATE_AFTER_MS = 380;

/**
 * 5. The milestone card of the game: two tasks done, the third is the
 * visitor's to tick. The tick completes the milestone with the same
 * celebration as in the app (the card, the confetti, the XP; the sound only
 * when the visitor switched it on). "Try again" puts the task back.
 */
export function MilestoneDemo({ className }: { className?: string }) {
  const t = useTranslations("marketing.home.game.demo");
  const { celebrate } = useCelebration();
  const celebrating = useCelebrationOpen();
  const [ticked, setTicked] = useState(false);
  const [done, setDone] = useState(false);
  const [sound, setSound] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  // The milestone counts as done once the celebration has been closed.
  useEffect(() => {
    if (ticked && !celebrating && timer.current === null) setDone(true);
  }, [ticked, celebrating]);

  function tick() {
    if (ticked) return;
    setTicked(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      celebrate({
        title: t("celebrationTitle"),
        subtitle: t("title"),
        reward: t("celebrationReward"),
        xp: MILESTONE_XP,
        sound,
      });
    }, CELEBRATE_AFTER_MS);
  }

  function reset() {
    setTicked(false);
    setDone(false);
  }

  const doneCount = ticked ? 3 : 2;

  return (
    <article
      aria-label={t("label")}
      className={cn(
        "flex flex-col gap-5 rounded-[1.25rem] border-2 border-ink bg-surface p-6 text-ink shadow-[10px_10px_0_0_var(--color-ink)] sm:p-8",
        className,
      )}
    >
      <header className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4 text-sm font-semibold">
          <span className="text-violet">{t("chapter")}</span>
          <span className="text-ink-muted tabular-nums" aria-live="polite">
            {t("progress", { done: String(doneCount), total: "3" })}
          </span>
        </div>
        <h3 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">{t("title")}</h3>
      </header>

      <ul className="flex flex-col gap-2.5">
        {TASKS.map((task, index) => {
          const fixed = index < 2;
          const checked = fixed || ticked;
          return (
            <li key={task}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                disabled={fixed || ticked}
                onClick={tick}
                className={cn(
                  "flex min-h-14 w-full items-center gap-3.5 rounded-xl border-2 border-ink px-3.5 text-left text-base font-semibold outline-none transition-colors duration-(--motion-fast) focus-visible:ring-4 focus-visible:ring-violet/40 sm:text-[1.0625rem]",
                  checked ? "bg-canvas" : "cursor-pointer bg-surface hover:bg-canvas/60",
                  fixed && "cursor-default",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors duration-(--motion-fast)",
                    checked ? "border-violet bg-violet text-on-violet" : "border-ink bg-surface",
                  )}
                >
                  {checked && (
                    <CheckIcon
                      className={cn("size-4", index === 2 && "motion-safe:animate-in motion-safe:zoom-in-50")}
                      strokeWidth={3.5}
                    />
                  )}
                </span>
                <span>{t(task)}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        {done ? (
          <>
            <p role="status" className="inline-flex items-center gap-2 font-bold text-gold">
              <TrophyIcon aria-hidden className="size-4" />
              {t("done")}
            </p>
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 font-semibold text-ink underline decoration-2 underline-offset-4 outline-none hover:text-violet focus-visible:ring-4 focus-visible:ring-violet/40"
            >
              <RotateCcwIcon aria-hidden className="size-4" />
              {t("replay")}
            </button>
          </>
        ) : (
          <>
            <p className="text-ink-muted">{t("hint")}</p>
            <button
              type="button"
              aria-pressed={sound}
              onClick={() => setSound((on) => !on)}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 outline-none focus-visible:ring-4 focus-visible:ring-violet/40",
                sound ? "font-semibold text-ink" : "text-ink-muted hover:text-ink",
              )}
            >
              {sound ? (
                <Volume2Icon aria-hidden className="size-4" />
              ) : (
                <VolumeXIcon aria-hidden className="size-4" />
              )}
              {t("sound")}
            </button>
          </>
        )}
      </div>
    </article>
  );
}

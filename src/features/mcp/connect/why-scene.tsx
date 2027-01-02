"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckIcon, ListChecksIcon, MessageSquareTextIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { APP_NAME } from "@/lib/constants";
import { EASE, MOTION_S } from "@/lib/motion";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/**
 * The first screen of "Connect Gradus with your AI" (38.2): three benefits,
 * each with a small loop drawn from the app's own tokens (no stock icons:
 * a chat bubble that becomes a record, tiles that fill with numbers, five
 * clicks that collapse into one sentence), and one example that types itself
 * and shows what happens in the app. Every loop is one short motion per
 * element (≤ `count`), repeated on a shared beat; reduced motion shows the
 * end state and the example in full.
 */

/** One beat of every loop, seconds; the elements share it so they stay in step. */
const CYCLE_S = 3.6;

export const WHY_BENEFITS = ["writes", "sees", "sentence"] as const;
export type WhyBenefit = (typeof WHY_BENEFITS)[number];

export function WhyBenefits({ className }: { className?: string }) {
  const t = useTranslations("mcp.connect.why.benefits");
  return (
    <ul data-stagger="" className={cn("grid gap-3 sm:grid-cols-3", className)}>
      {WHY_BENEFITS.map((benefit) => (
        <li
          key={benefit}
          className="flex flex-col gap-3 rounded-2xl border border-line bg-canvas-deep/60 p-4"
        >
          <div aria-hidden className="h-16">
            {benefit === "writes" && <WritesLoop />}
            {benefit === "sees" && <SeesLoop />}
            {benefit === "sentence" && <SentenceLoop />}
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-ink">{t(`${benefit}.title`)}</h3>
            <p className="text-xs leading-relaxed text-ink-soft">
              {t(`${benefit}.text`, { appName: APP_NAME })}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The width of an element, kept fresh, so a pulse travels a measured track (translate, never `left`). */
function useMeasuredWidth() {
  const ref = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(element.offsetWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** A motion that plays once per beat: `at` seconds in, for `duration` seconds. */
function beat(at: number, duration: number, reduceMotion: boolean) {
  return reduceMotion
    ? { duration: 0 }
    : {
        duration,
        ease: EASE.enter,
        delay: at,
        repeat: Infinity,
        repeatDelay: CYCLE_S - duration,
      };
}

/** A bubble on the left says it, a pulse crosses, a record appears on the right. */
function WritesLoop() {
  const reduceMotion = useReducedMotionSafe();
  const { ref: track, width } = useMeasuredWidth();
  return (
    <div className="relative flex h-full items-center gap-2">
      <motion.span
        className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-violet/40 bg-violet/15 px-2.5 py-1.5"
        initial={reduceMotion ? false : { opacity: 0, y: 4 }}
        animate={reduceMotion ? { opacity: 1, y: 0 } : { opacity: [0, 1, 1, 1, 1, 0], y: [4, 0, 0, 0, 0, 0] }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { duration: CYCLE_S, times: [0, 0.08, 0.5, 0.7, 0.88, 1], repeat: Infinity, ease: "linear" }
        }
      >
        {[0, 1, 2].map((dot) => (
          <motion.span
            key={dot}
            className="size-1.5 rounded-full bg-violet"
            animate={reduceMotion ? { opacity: 1 } : { opacity: [0.35, 1, 0.35] }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { duration: MOTION_S.count, repeat: Infinity, delay: dot * 0.12, ease: "easeInOut" }
            }
          />
        ))}
      </motion.span>
      <span ref={track} className="relative h-0.5 min-w-4 flex-1 rounded-full bg-line-strong">
        {!reduceMotion && width > 0 && (
          <motion.span
            className="absolute top-1/2 left-0 size-2 -translate-y-1/2 rounded-full bg-teal shadow-glow"
            initial={{ x: 0, opacity: 0 }}
            animate={{ x: [0, Math.max(0, width - 8)], opacity: [0, 1, 1, 0] }}
            transition={beat(0.7, MOTION_S.count, false)}
          />
        )}
      </span>
      <motion.span
        className="flex items-center gap-1.5 rounded-xl border border-teal/40 bg-surface px-2 py-1.5 text-[11px] text-ink"
        initial={reduceMotion ? false : { opacity: 0, scale: 0.85 }}
        animate={reduceMotion ? { opacity: 1, scale: 1 } : { opacity: [0, 1, 1, 0], scale: [0.85, 1, 1, 1] }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { duration: CYCLE_S, times: [0.36, 0.44, 0.88, 1], repeat: Infinity, ease: EASE.enter }
        }
      >
        <CheckIcon className="size-3 text-teal" strokeWidth={3} />
        <span className="h-1.5 w-8 rounded-full bg-ink/70" />
      </motion.span>
    </div>
  );
}

/** Three tiles fill with a bar, one after another, like the dashboard answering. */
function SeesLoop() {
  const reduceMotion = useReducedMotionSafe();
  const tiles = [
    { tone: "bg-gold", width: "70%" },
    { tone: "bg-teal", width: "45%" },
    { tone: "bg-violet", width: "85%" },
  ];
  return (
    <div className="grid h-full grid-cols-3 gap-2">
      {tiles.map((tile, index) => (
        <div
          key={tile.tone}
          className="flex flex-col justify-end gap-1.5 rounded-xl border border-line bg-surface p-2"
        >
          <motion.span
            className="block h-1.5 w-6 rounded-full bg-ink/60"
            initial={reduceMotion ? false : { opacity: 0.3 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: [0.3, 1, 1, 0.3] }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { duration: CYCLE_S, times: [0, 0.12 + index * 0.08, 0.85, 1], repeat: Infinity, ease: "linear" }
            }
          />
          <span className="block h-1.5 w-full overflow-hidden rounded-full bg-line">
            <motion.span
              className={cn("block h-full origin-left rounded-full", tile.tone)}
              style={{ width: tile.width }}
              initial={reduceMotion ? false : { scaleX: 0 }}
              animate={reduceMotion ? { scaleX: 1 } : { scaleX: [0, 1, 1, 0] }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : {
                      duration: CYCLE_S,
                      times: [0.1 + index * 0.08, 0.26 + index * 0.08, 0.85, 1],
                      repeat: Infinity,
                      ease: EASE.enter,
                    }
              }
            />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Five small clicks on the left shrink away while one sentence grows on the right. */
function SentenceLoop() {
  const reduceMotion = useReducedMotionSafe();
  return (
    <div className="flex h-full items-center gap-3">
      <div className="grid shrink-0 grid-cols-3 gap-1">
        {[0, 1, 2, 3, 4].map((click) => (
          <motion.span
            key={click}
            className={cn(
              "block size-3.5 rounded-md border border-line-strong bg-surface",
              click === 4 && "col-start-2",
            )}
            initial={reduceMotion ? false : { opacity: 1, scale: 1 }}
            animate={reduceMotion ? { opacity: 0.35, scale: 0.85 } : { opacity: [1, 1, 0.25, 0.25, 1], scale: [1, 1, 0.6, 0.6, 1] }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : {
                    duration: CYCLE_S,
                    times: [0, 0.12 + click * 0.06, 0.2 + click * 0.06, 0.88, 1],
                    repeat: Infinity,
                    ease: EASE.standard,
                  }
            }
          />
        ))}
      </div>
      <motion.span
        className="flex h-8 min-w-0 flex-1 origin-left items-center gap-1.5 rounded-2xl rounded-bl-md border border-violet/40 bg-violet/15 px-2.5"
        initial={reduceMotion ? false : { scaleX: 0.2, opacity: 0 }}
        animate={reduceMotion ? { scaleX: 1, opacity: 1 } : { scaleX: [0.2, 1, 1, 0.2], opacity: [0, 1, 1, 0] }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { duration: CYCLE_S, times: [0.14, 0.3, 0.88, 1], repeat: Infinity, ease: EASE.enter }
        }
      >
        <MessageSquareTextIcon className="size-3 shrink-0 text-violet" />
        <span className="h-1.5 flex-1 rounded-full bg-ink/70" />
      </motion.span>
    </div>
  );
}

/** How fast the example types, ms per character. */
const TYPE_MS = 28;
/** The results stay this long before the example starts over. */
const HOLD_MS = 3200;

/**
 * One example that types itself into a chat box and then shows the two
 * things that happen in the app. Reduced motion shows it written out.
 */
export function TypedExample({ className }: { className?: string }) {
  const t = useTranslations("mcp.connect.why");
  const reduceMotion = useReducedMotionSafe();
  const sentence = t("example");
  const [typed, setTyped] = useState(reduceMotion ? sentence.length : 0);
  const done = typed >= sentence.length;

  useEffect(() => {
    if (reduceMotion) {
      setTyped(sentence.length);
      return;
    }
    let cancelled = false;
    let timer = 0;
    const tick = (count: number) => {
      if (cancelled) return;
      setTyped(count);
      if (count < sentence.length) {
        timer = window.setTimeout(() => tick(count + 1), TYPE_MS);
      } else {
        timer = window.setTimeout(() => tick(0), HOLD_MS);
      }
    };
    timer = window.setTimeout(() => tick(1), 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sentence, reduceMotion]);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">{t("exampleLabel")}</p>
      <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3">
        <div
          className="flex min-h-11 items-start gap-2.5 rounded-xl border border-line-strong bg-canvas-deep px-3 py-2.5 text-sm text-ink"
          aria-label={sentence}
        >
          <MessageSquareTextIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-violet" />
          <span aria-hidden className="min-w-0">
            {sentence.slice(0, typed)}
            {!reduceMotion && (
              <span
                className={cn(
                  "ml-px inline-block h-4 w-0.5 translate-y-0.5 bg-violet align-baseline",
                  done ? "opacity-0" : "animate-pulse",
                )}
              />
            )}
          </span>
        </div>
        <AnimatePresence>
          {done && (
            <motion.ul
              key="results"
              className="flex flex-col gap-1.5 pl-1"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: MOTION_S.fast } }}
            >
              {(["note", "tasks"] as const).map((result, index) => (
                <motion.li
                  key={result}
                  className="flex items-center gap-2 text-xs text-ink-soft"
                  initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { duration: MOTION_S.base, ease: EASE.enter, delay: 0.15 + index * 0.25 }
                  }
                >
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-teal/15 text-teal">
                    {result === "note" ? (
                      <CheckIcon className="size-3" strokeWidth={3} data-check-draw="" />
                    ) : (
                      <ListChecksIcon className="size-3" />
                    )}
                  </span>
                  {t(`results.${result}`)}
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

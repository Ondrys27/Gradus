"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useInView } from "framer-motion";
import { BellRingIcon, CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { TypingDots } from "@/components/grady/typing-dots";
import { TRANSITION } from "@/lib/motion";
import { isMotionFull } from "@/lib/motion-preference";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import {
  OPENING_AT_ONCE,
  REPLY_AT_ONCE,
  openingFrameAt,
  openingMoments,
  replyFrameAt,
  replyMoments,
  type OpeningFrame,
  type ReplyFrame,
} from "./chat-script";

const OPENING_START: OpeningFrame = { question: false, typing: false, answer: false };
const REPLY_START: ReplyFrame = { typing: false, confirmation: false };

/**
 * 4. The conversation with Grady. It plays once when it comes on screen: the
 * question pops in, the same writing bubble as in the app (38.4) stays for
 * about two seconds, the answer arrives with one button. The button really
 * works: pressed, it is marked as used, Grady writes again and confirms.
 * With reduced motion the thread is there at once and the button still works.
 * The server HTML has the whole opening too (readable without JavaScript);
 * only after hydration, and only while the chat is still below the fold, it
 * is emptied to play when it arrives, so nothing on screen ever blinks.
 */
export function GradyChat({ className }: { className?: string }) {
  const t = useTranslations("marketing.home.grady.chat");
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20% 0px" });
  const reduce = useReducedMotionSafe();
  // "still" = the whole opening as the server drew it; "armed" = emptied below the fold, plays in view.
  const [mode, setMode] = useState<"still" | "armed">("still");
  const [opening, setOpening] = useState<OpeningFrame>(OPENING_AT_ONCE);
  const [pressedAt, setPressedAt] = useState<number | null>(null);
  const [reply, setReply] = useState<ReplyFrame>(REPLY_START);

  // After hydration: a chat still below the fold is emptied so it can play when it comes.
  useEffect(() => {
    const element = ref.current;
    if (!element || reduce || !isMotionFull()) return;
    if (element.getBoundingClientRect().top < window.innerHeight) return;
    setOpening(OPENING_START);
    setMode("armed");
  }, [reduce]);

  // The opening, on timers from the moment the chat is on screen.
  useEffect(() => {
    if (!inView || mode !== "armed") return;
    if (reduce) {
      setOpening(OPENING_AT_ONCE);
      return;
    }
    const start = performance.now();
    const timers = openingMoments().map((at) =>
      window.setTimeout(() => setOpening(openingFrameAt(performance.now() - start + 1)), at),
    );
    return () => timers.forEach(window.clearTimeout);
  }, [inView, reduce, mode]);

  // The reply, on timers from the press.
  useEffect(() => {
    if (pressedAt === null) return;
    if (reduce) {
      setReply(REPLY_AT_ONCE);
      return;
    }
    const timers = replyMoments().map((at) =>
      window.setTimeout(() => setReply(replyFrameAt(performance.now() - pressedAt + 1)), at),
    );
    return () => timers.forEach(window.clearTimeout);
  }, [pressedAt, reduce]);

  const shown = reduce ? OPENING_AT_ONCE : opening;
  // Bubbles drawn by the server stand still (an entrance would start them hidden in the HTML).
  const enter = mode === "armed";
  const replied = reduce && pressedAt !== null ? REPLY_AT_ONCE : reply;
  const pressed = pressedAt !== null;

  return (
    // Tall enough for the whole thread, so nothing below moves while it plays.
    <figure
      ref={ref}
      className={cn("flex min-h-[31rem] flex-col gap-3.5 sm:min-h-[26rem] lg:min-h-[28rem]", className)}
    >
      <div aria-live="polite" className="flex flex-col gap-3.5">
        {shown.question && (
          <Bubble side="user" enter={enter}>
            <p className="text-base leading-snug sm:text-lg">{t("question")}</p>
          </Bubble>
        )}
        {shown.typing && <Writing label={t("typing")} />}
        {shown.answer && (
          <Bubble side="grady" name={t("name")} enter={enter}>
            <p className="text-base leading-snug sm:text-lg">{t("answer")}</p>
            <button
              type="button"
              aria-pressed={pressed}
              disabled={pressed}
              onClick={() => setPressedAt(performance.now())}
              className={cn(
                "mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-[0.625rem] px-4 text-sm font-bold outline-none transition-[background-color,color] duration-(--motion-fast) focus-visible:ring-4 focus-visible:ring-violet/40 sm:text-[0.9375rem]",
                pressed
                  ? "cursor-default border border-line bg-surface-hover text-ink-muted"
                  : "bg-violet text-on-violet hover:bg-violet/90",
              )}
            >
              {pressed ? (
                <CheckIcon aria-hidden className="size-4" />
              ) : (
                <BellRingIcon aria-hidden className="size-4" />
              )}
              {pressed ? t("actionDone") : t("action")}
            </button>
          </Bubble>
        )}
        {replied.typing && <Writing label={t("typing")} />}
        {replied.confirmation && (
          <Bubble side="grady" name={t("name")} enter>
            <p className="text-base leading-snug sm:text-lg">{t("followUp")}</p>
          </Bubble>
        )}
      </div>
      <figcaption className="text-sm text-ink-muted">{t("caption")}</figcaption>
    </figure>
  );
}

function Bubble({
  side,
  name,
  enter,
  children,
}: {
  side: "user" | "grady";
  name?: string;
  /** Pops in; false for a bubble that is in the HTML from the start. */
  enter: boolean;
  children: ReactNode;
}) {
  const reduce = useReducedMotionSafe();
  return (
    <motion.div
      initial={reduce || !enter ? false : { opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={TRANSITION.enter}
      style={{ transformOrigin: side === "user" ? "100% 100%" : "0% 0%" }}
      className={cn(
        "flex max-w-[92%] flex-col px-5 py-4",
        side === "user"
          ? "self-end rounded-2xl rounded-br-md bg-canvas-deep text-ink [&_p]:text-ink"
          : "w-full self-start rounded-2xl rounded-tl-md border-[1.5px] border-ink/90 text-ink sm:max-w-[96%]",
      )}
    >
      {name && <span className="mb-1.5 text-sm font-bold text-ink">{name}</span>}
      {children}
    </motion.div>
  );
}

function Writing({ label }: { label: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={TRANSITION.enter}
      className="flex"
    >
      <TypingDots label={label} />
    </motion.div>
  );
}

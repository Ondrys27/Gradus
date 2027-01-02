"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { FlameIcon, SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCloseOnErrorScreen } from "@/features/errors/error-screen-state";
import { useLevelUnseen } from "@/features/game/overview-queries";
import { useGameState, useIsPlaying } from "@/features/game/queries";
import { SearchIconButton, SearchTrigger } from "@/features/search/search-trigger";
import { GuideButton } from "@/features/tutorial/guide/guide-button";
import { SpaceCreateHost } from "@/features/account/space-create-dialog";
import { AiConnectHost } from "@/features/mcp/connect/ai-connect-host";
import { SpaceNameHost } from "@/features/account/space-name-dialog";
import { useAnimationsEnabled } from "@/lib/animation-preference";
import { formatNumber } from "@/lib/format";
import { TRANSITION } from "@/lib/motion";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import { BetaBadge } from "./beta-badge";
import { InboxBell } from "./inbox-bell";
import { Logo } from "./logo";
import { SpaceBadge, SpaceStripe, SpaceSwitcher } from "./space-switcher";
import { useReducedMotionSafe } from "@/lib/use-media-query";

/** The level window is not part of the first load; it loads on the first tap. */
const LevelDialog = dynamic(
  () => import("@/features/game/level-dialog").then((module) => module.LevelDialog),
  { ssr: false },
);

/**
 * 72 px bar above the content column: search in the middle, then the company
 * switcher, help, streak, level and account on the right. On phones search
 * sits behind a magnifier and the companies are in the profile menu.
 */
export function TopBar() {
  const t = useTranslations("topBar");
  const osReducedMotion = useReducedMotionSafe();
  const animationsEnabled = useAnimationsEnabled();
  const reduceMotion = osReducedMotion || !animationsEnabled;
  const settings = useFormatSettings();
  const game = useGameState();
  const streakDays = game.data?.streak ?? 0;
  const level = game.data?.level ?? 1;
  // Tool mode (and a worker) shows no XP, level or streak; they stay stored for a return to the game.
  const showGame = useIsPlaying();
  const [levelOpen, setLevelOpen] = useState(false);
  const closeLevel = useCallback(() => setLevelOpen(false), []);
  useCloseOnErrorScreen(closeLevel);
  // Mounted from the first opening on, so closing can animate out.
  const [levelMounted, setLevelMounted] = useState(false);
  // A level reached and not yet looked at in the window: the pill keeps pulsing.
  const levelUnseen = useLevelUnseen(level) && showGame;
  const streakLabel = t("streak.long", {
    count: streakDays,
    days: formatNumber(streakDays, {}, settings),
  });
  const levelLabel = t("level.long", { level: formatNumber(level, {}, settings) });

  // A short pulse whenever XP moves the pills, so a gain is felt even when unwatched.
  const [pulse, setPulse] = useState<"streak" | "level" | null>(null);
  const previous = useRef({ streak: streakDays, level });
  useEffect(() => {
    if (!game.data) return;
    if (level !== previous.current.level) setPulse("level");
    else if (streakDays !== previous.current.streak) setPulse("streak");
    previous.current = { streak: streakDays, level };
  }, [game.data, streakDays, level]);
  useEffect(() => {
    if (!pulse) return;
    const timer = setTimeout(() => setPulse(null), 700);
    return () => clearTimeout(timer);
  }, [pulse]);

  return (
    <header
      className="sticky top-0 z-30 border-b border-line/50 bg-canvas/70 pt-[env(safe-area-inset-top)] backdrop-blur-xl"
    >
      <SpaceStripe />
      <div className="relative flex h-18 items-center gap-2 pr-[max(--spacing(4),env(safe-area-inset-right))] pl-[max(--spacing(4),env(safe-area-inset-left))] md:grid md:grid-cols-[1fr_minmax(0,480px)_1fr] md:gap-4 md:pr-[max(--spacing(8),env(safe-area-inset-right))] md:pl-8">
        <Link
          href="/app"
          aria-label={t("home")}
          className="grid size-11 shrink-0 place-items-center rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
        >
          <Logo className="h-6" startTarget />
        </Link>
        {/* Under 400 px the row would push the page wider (31.2). */}
        <BetaBadge className="-ml-1 max-[399px]:hidden md:hidden" />
        <SpaceBadge className="md:hidden" />

        <div aria-hidden className="hidden md:block" />
        <SearchTrigger className="hidden md:flex" />
        <div className="flex-1 md:hidden" />
        <SearchIconButton className="md:hidden" />

        <div className="flex shrink-0 items-center gap-1 md:gap-2 md:justify-self-end">
          {/* Search, then the company switcher, then help (36.5). */}
          <SpaceSwitcher className="hidden md:inline-flex" />
          <Suspense>
            <GuideButton />
          </Suspense>
          {showGame && (
            <div data-tour="level" className="flex items-center gap-1 md:gap-2">
              {/* A phone has room for the level only; the streak is in the level window. */}
              <motion.span
                animate={{ scale: !reduceMotion && pulse === "streak" ? [1, 1.18, 1] : 1 }}
                transition={TRANSITION.count}
                className="hidden h-9 items-center gap-1.5 rounded-full md:inline-flex border border-gold/40 bg-gold/10 px-3 text-sm font-semibold whitespace-nowrap text-gold shadow-[0_0_18px_-6px_var(--color-gold)]"
                title={streakLabel}
              >
                <FlameIcon aria-hidden className="size-4" />
                <span className="tabular-nums">
                  <span aria-hidden className="lg:hidden">
                    {formatNumber(streakDays, {}, settings)}
                  </span>
                  <span className="hidden lg:inline">{streakLabel}</span>
                </span>
                <span className="sr-only lg:hidden">{streakLabel}</span>
              </motion.span>
              <motion.button
                type="button"
                onClick={() => {
                  setLevelMounted(true);
                  setLevelOpen(true);
                }}
                aria-haspopup="dialog"
                aria-label={
                  levelUnseen
                    ? t("level.newLevel", { level: levelLabel })
                    : t("level.open", { level: levelLabel })
                }
                animate={{
                  scale: reduceMotion
                    ? 1
                    : levelUnseen
                      ? [1, 1.1, 1]
                      : pulse === "level"
                        ? [1, 1.18, 1]
                        : 1,
                }}
                transition={
                  levelUnseen && !reduceMotion
                    ? { duration: 1.4, ease: "easeInOut", repeat: Infinity }
                    : TRANSITION.count
                }
                className={cn(
                  "relative inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-teal/40 bg-teal/10 px-3 text-sm font-semibold whitespace-nowrap text-teal shadow-[0_0_18px_-6px_var(--color-teal)] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 mouse:h-9",
                  levelUnseen && "border-teal shadow-[0_0_24px_-2px_var(--color-teal)]",
                )}
                title={levelLabel}
              >
                <SparklesIcon aria-hidden className="size-4" />
                <span className="tabular-nums">
                  <span aria-hidden className="lg:hidden">
                    {formatNumber(level, {}, settings)}
                  </span>
                  <span className="hidden lg:inline">{levelLabel}</span>
                </span>
                {levelUnseen && (
                  <span
                    aria-hidden
                    className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-gold shadow-[0_0_8px_var(--color-gold)]"
                  />
                )}
              </motion.button>
            </div>
          )}
          <InboxBell />
          <AccountMenu />
        </div>
      </div>
      {showGame && levelMounted && <LevelDialog open={levelOpen} onOpenChange={setLevelOpen} />}
      <SpaceNameHost />
      <SpaceCreateHost />
      <AiConnectHost />
    </header>
  );
}

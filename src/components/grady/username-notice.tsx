"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { AtSignIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useProfile, useSession } from "@/features/account/queries";
import { coldCallingKeys } from "@/features/cold-calling/timer-queries";
import type { TimerReading } from "@/features/cold-calling/timer-logic";
import { gradyOverlay, useGradyOverlay } from "@/features/grady/overlay-store";
import { clientBlock, NOTES_INTRO_SETTLE_MS, usernameNoticeDue } from "@/features/grady/proactive";
import { useDismissUsernameNotice, useUsernameMeta } from "@/features/profile/username-queries";
import { settingsHref } from "@/features/settings/groups";
import { track } from "@/lib/analytics/client";
import { useIsPhone, useReducedMotionSafe } from "@/lib/use-media-query";
import { Grady, GRADY_SIZES, type GradyState } from "./grady";
import { SpeechBubble, TypedText } from "./speech-bubble";
import { MOTION_S, TRANSITION } from "@/lib/motion";

const TICK_MS = 1_000;

function dialogOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

/**
 * Once, to accounts from before 34.4: "You have a new username @… — you can
 * change it in Settings." A fixed text, no model call. Like the Notes
 * introduction it waits until nothing else is on screen and takes the
 * session's one proactive appearance; it is switched off in the database the
 * moment it shows, so it never comes back.
 */
export function UsernameNotice({ panelOpen }: { panelOpen: boolean }) {
  const { user, worker } = useSession();
  const profile = useProfile();
  const meta = useUsernameMeta(user.id);
  const dismiss = useDismissUsernameNotice(user.id);
  const queryClient = useQueryClient();
  const tourActive = useGradyOverlay((state) => state.tourActive);
  const summaryOpen = useGradyOverlay((state) => state.summaryOpen);
  const shownThisSession = useGradyOverlay((state) => state.proactiveShown);
  const [shown, setShown] = useState<string | null>(null);

  const due = usernameNoticeDue({
    noticePending: meta?.noticePending,
    onboardingCompletedAt: profile.onboarding_completed_at,
    worker: Boolean(worker),
  });

  const busy = panelOpen || tourActive || summaryOpen;
  useEffect(() => {
    gradyOverlay.setNoticeOpen("usernameNotice", shown !== null);
  }, [shown]);
  useEffect(() => () => gradyOverlay.setNoticeOpen("usernameNotice", false), []);
  const state = useRef({ busy });
  state.current = { busy };

  useEffect(() => {
    if (!due || shownThisSession || shown !== null || !profile.username) return;
    let calmSince = Date.now();
    const interval = window.setInterval(() => {
      const timer = queryClient.getQueryData<TimerReading>(coldCallingKeys.timer(user.id));
      const now = Date.now();
      const blocked = clientBlock({
        now,
        pageSince: calmSince,
        shownThisSession: gradyOverlay.get().proactiveShown,
        timerRunning: timer?.running ?? false,
        dialogOpen: dialogOpen(),
        busy: state.current.busy,
        visible: document.visibilityState === "visible",
        settleMs: NOTES_INTRO_SETTLE_MS,
      });
      if (blocked === "settling") return;
      if (blocked) {
        calmSince = now;
        return;
      }
      window.clearInterval(interval);
      gradyOverlay.markProactiveShown();
      setShown(profile.username);
      // Switched off when shown: it never comes back, whatever the user does next.
      dismiss.mutate();
      track("jarvis_username_notice", { action: "shown" });
    }, TICK_MS);
    return () => window.clearInterval(interval);
    // `dismiss.mutate` is stable; the rest is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, shownThisSession, shown, queryClient, user.id, profile.username]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-0 z-nav overflow-hidden">
      <AnimatePresence>
        {shown !== null && (
          <UsernameCallout key="username-notice" username={shown} onDone={() => setShown(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

function UsernameCallout({ username, onDone }: { username: string; onDone: () => void }) {
  const t = useTranslations("grady.usernameNotice");
  const router = useRouter();
  const reduceMotion = useReducedMotionSafe();
  const isPhone = useIsPhone();
  const [pose, setPose] = useState<GradyState>("waving");

  useEffect(() => {
    const timer = window.setTimeout(() => setPose("idle"), 2400);
    return () => window.clearTimeout(timer);
  }, []);

  const close = () => {
    track("jarvis_username_notice", { action: "close" });
    onDone();
  };
  const open = () => {
    track("jarvis_username_notice", { action: "open" });
    router.push(settingsHref("username"));
    onDone();
  };

  return (
    <motion.div
      initial={reduceMotion ? { opacity: 0 } : { opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 1, transition: { duration: MOTION_S.max } }}
      data-testid="username-notice"
      className="pointer-events-auto absolute bottom-[calc(12px+64px+12px+env(safe-area-inset-bottom))] left-[max(16px,env(safe-area-inset-left))] flex w-[min(380px,calc(100vw-32px))] flex-col-reverse items-start gap-1 md:bottom-[max(24px,env(safe-area-inset-bottom))] md:left-[calc(var(--app-sidebar-width,0px)+24px)] md:w-auto md:flex-row md:items-end md:gap-2 lg:left-[calc(var(--app-sidebar-width,0px)+32px)]"
    >
      <Grady size={GRADY_SIZES.bubble} state={pose} enterFrom="left" />
      <motion.div
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, transition: TRANSITION.exit }}
        transition={reduceMotion ? TRANSITION.none : { ...TRANSITION.enter, delay: 0.6 }}
        className="w-full origin-bottom-left md:mb-10 md:w-[340px]"
      >
        <SpeechBubble
          tail={isPhone ? { side: "bottom", align: "start" } : { side: "left", align: "end" }}
          onClose={close}
          closeLabel={t("close")}
        >
          <p className="mb-1 text-xs font-semibold tracking-wide text-teal uppercase">
            {t("heading")}
          </p>
          <TypedText text={t("text", { username })} />
          <div className="mt-3 flex items-center gap-2">
            <Button size="sm" onClick={open}>
              <AtSignIcon aria-hidden />
              {t("open")}
            </Button>
          </div>
        </SpeechBubble>
      </motion.div>
    </motion.div>
  );
}

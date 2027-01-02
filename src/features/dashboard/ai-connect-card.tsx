"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useProfile, useSession } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { requestAiConnect } from "@/features/mcp/connect/ai-connect-host";
import { nudgeDue } from "@/features/mcp/connect-nudge";
import { ClaudeLinkIllustration } from "@/features/mcp/link-illustration";
import { useClaudeConnection, useClaudeNudgeState, useMarkClaudeNudge } from "@/features/mcp/queries";
import { track } from "@/lib/analytics/client";
import { APP_NAME } from "@/lib/constants";
import { TRANSITION } from "@/lib/motion";
import { useFormatSettings } from "@/lib/use-format-settings";
import { useReducedMotionSafe } from "@/lib/use-media-query";
import { useFeedbackStatus } from "./feedback-queries";

/**
 * "Connect Gradus with your AI" on the dashboard (36.9, 38.2): a quiet card,
 * once, for an owner who passed the window without connecting. It appears on
 * the second day with the app open, stays that one day, and a close hides it
 * for good (connect-nudge.ts). It never shows to an account that has
 * connected a client, and it leaves on its own the moment one connects.
 * "Connect" opens the window on "Which AI do you use?".
 */
export function AiConnectCard() {
  const t = useTranslations("dashboard.aiCard");
  const reduceMotion = useReducedMotionSafe();
  const { worker } = useSession();
  const workspace = useWorkspace();
  const own = workspace.role === "owner" && !worker;
  const profile = useProfile();
  const settings = useFormatSettings();
  const feedback = useFeedbackStatus(own);
  const connection = useClaudeConnection();
  const nudge = useClaudeNudgeState();
  const mark = useMarkClaudeNudge();
  const [closed, setClosed] = useState(false);

  const facts = nudge.data ?? null;
  const due =
    own &&
    !closed &&
    facts !== null &&
    feedback.data !== undefined &&
    nudgeDue(
      {
        onboardingCompletedAt: profile.onboarding_completed_at,
        activeDays: feedback.data?.activeDays ?? 0,
        connection: connection.data ?? null,
        shownAt: facts.shownAt,
        dismissedAt: facts.dismissedAt,
      },
      new Date(),
      settings.timeZone,
    );

  // The first showing is kept, so the card is gone on any later day.
  const shown = useRef(false);
  useEffect(() => {
    if (!due || shown.current) return;
    shown.current = true;
    track("claude_connect_nudge", { where: "dashboard", action: "shown" });
    if (!facts?.shownAt) {
      mark.mutate(
        { shownAt: new Date().toISOString() },
        { onError: (error) => console.error("[ai-card] could not keep the showing", error) },
      );
    }
  }, [due, facts?.shownAt, mark]);

  function dismiss() {
    setClosed(true);
    track("claude_connect_nudge", { where: "dashboard", action: "dismissed" });
    mark.mutate(
      { dismissedAt: new Date().toISOString() },
      { onError: (error) => console.error("[ai-card] could not keep the close", error) },
    );
  }

  return (
    <AnimatePresence>
      {due && (
        <motion.section
          aria-label={t("title", { appName: APP_NAME })}
          data-testid="ai-connect-card"
          initial={reduceMotion ? false : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
          transition={reduceMotion ? TRANSITION.none : TRANSITION.enter}
          className="overflow-hidden"
        >
          <div className="relative flex flex-col gap-4 rounded-card border border-line bg-surface p-4 sm:flex-row sm:items-center sm:gap-6">
            <ClaudeLinkIllustration connected={false} size="sm" className="shrink-0 self-center sm:w-56" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="text-sm font-semibold text-ink">{t("title", { appName: APP_NAME })}</h2>
              <p className="text-sm text-ink-soft">{t("description", { appName: APP_NAME })}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    track("claude_connect_nudge", { where: "dashboard", action: "opened" });
                    requestAiConnect({ reason: "dashboard", spaceId: null });
                  }}
                >
                  {t("connect")}
                </Button>
              </div>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label={t("close")}
              className="absolute top-2 right-2 grid size-11 place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 sm:static sm:-mt-1 sm:-mr-1 sm:self-start mouse:size-8"
            >
              <XIcon aria-hidden className="size-4" />
            </button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { accountKeys, useSession } from "@/features/account/queries";
import { isRunning } from "@/features/tutorial/engine";
import { useGuide } from "@/features/tutorial/guide/guide-store";
import { useTutorialState } from "@/features/tutorial/queries";
import { createClient } from "@/lib/supabase/client";
import {
  appOpenedAt,
  parseFeedbackStatus,
  settleDelay,
  type FeedbackMoment,
  type FeedbackStatus,
} from "./feedback-gate";

/**
 * The facts a request for an opinion waits for (32.3), read with the user's
 * own client from feedback_status(), and the moment: whether the tutorial or
 * a guide runs and how long the app has been open. The component asking
 * renders again once the first minutes have passed.
 */

export const feedbackKeys = {
  status: (userId: string) => ["feedback", userId, "status"] as const,
};

export function useFeedbackStatus(enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: feedbackKeys.status(user.id),
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<FeedbackStatus | null> => {
      const { data, error } = await createClient().rpc("feedback_status");
      if (error) throw error;
      return parseFeedbackStatus(data);
    },
  });
}

export function useFeedbackMoment(status: FeedbackStatus | null | undefined): FeedbackMoment {
  const tutorialState = useTutorialState();
  const guideRuns = useGuide((state) => state.run !== null);
  const openedAt = useMemo(() => appOpenedAt(), []);
  const [, setTick] = useState(0);
  useEffect(() => {
    const delay = settleDelay(status ?? null, openedAt, Date.now());
    if (delay <= 0) return;
    const timer = window.setTimeout(() => setTick((tick) => tick + 1), delay + 50);
    return () => window.clearTimeout(timer);
  }, [status, openedAt]);
  return {
    now: new Date(),
    openedAt,
    tutorial: isRunning(tutorialState.state) || guideRuns,
  };
}

/** Keeps the moment of an answer or a close: the next request of any kind waits the interval. */
export function useMarkFeedback() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (at: string) => {
      const { error } = await createClient().from("profiles").update({ feedback_last_at: at }).eq("id", user.id);
      if (error) throw error;
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: feedbackKeys.status(user.id) }),
        queryClient.invalidateQueries({ queryKey: accountKeys.profile(user.id) }),
      ]),
  });
}

"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/account/queries";
import { contactKeys } from "../queries";
import {
  isRunning,
  type LookupProgress,
  type LookupRequest,
  type LookupRequestResult,
} from "./types";

const ENDPOINT = "/api/contact-emails";
/** A pause between two rounds, so the list breathes and other tabs get a turn. */
const ROUND_PAUSE_MS = 1_500;
/** After a failed round the list tries again later, never in a tight loop. */
const RETRY_PAUSE_MS = 15_000;

export const emailLookupKeys = {
  /** Under "contacts": a new generation or a deleted contact reads it again. */
  progress: (userId: string) => ["contacts", userId, "email-lookup"] as const,
};

/** The company's running lookups; null while unknown or without the right to see them. */
export function useEmailLookupProgress(enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: emailLookupKeys.progress(user.id),
    enabled,
    staleTime: 30_000,
    queryFn: async (): Promise<LookupProgress | null> => {
      const response = await fetch(ENDPOINT, { cache: "no-store" });
      if (response.status === 403) return null;
      if (!response.ok) throw new Error(`progress ${response.status}`);
      const body = (await response.json()) as { progress: LookupProgress };
      return body.progress;
    },
  });
}

/** "Try to find the e-mail" for one contact or the chosen ones. */
export function useRequestEmailLookup() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LookupRequest): Promise<LookupRequestResult> => {
      let response: Response;
      try {
        response = await fetch(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
      } catch {
        return { ok: false, code: "unknown" };
      }
      const body = (await response.json().catch(() => null)) as LookupRequestResult | null;
      return body ?? { ok: false, code: "unknown" };
    },
    onSuccess: (result) => {
      if (result.ok) {
        queryClient.setQueryData(emailLookupKeys.progress(user.id), result.progress);
      }
    },
  });
}

/** One driver per tab: two open views of the list never work the queue twice. */
let driver: symbol | null = null;

/**
 * While the company has lookups waiting and this view is open, asks the
 * server for a round at a time and refreshes the contacts as addresses come
 * in. Stops when nothing waits or the view closes; after a failure it tries
 * again later, never in a tight loop.
 */
export function useEmailLookupDriver(progress: LookupProgress | null | undefined) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const running = isRunning(progress);

  useEffect(() => {
    if (!running || driver) return;
    const me = Symbol("email-lookup-driver");
    driver = me;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const key = emailLookupKeys.progress(user.id);
    const mine = () => driver === me;
    const release = () => {
      if (mine()) driver = null;
    };
    const refreshContacts = () => {
      void queryClient.invalidateQueries({ queryKey: contactKeys.lists(user.id) });
      void queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === "contacts" &&
          query.queryKey[1] === user.id &&
          query.queryKey[2] === "detail",
      });
    };

    const round = async () => {
      if (!mine()) return;
      try {
        const response = await fetch(`${ENDPOINT}/process`, { method: "POST" });
        if (!response.ok) throw new Error(`process ${response.status}`);
        const body = (await response.json()) as { progress: LookupProgress; found: number };
        if (!mine()) return;
        queryClient.setQueryData(key, body.progress);
        if (body.found > 0) refreshContacts();
        if (!isRunning(body.progress)) {
          release();
          return;
        }
        timer = setTimeout(() => void round(), ROUND_PAUSE_MS);
      } catch {
        if (mine()) timer = setTimeout(() => void round(), RETRY_PAUSE_MS);
      }
    };
    void round();
    return () => {
      if (timer) clearTimeout(timer);
      release();
    };
  }, [running, user.id, queryClient]);
}

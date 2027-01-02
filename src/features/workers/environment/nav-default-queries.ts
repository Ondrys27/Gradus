"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOwnedSpaceId, useSession } from "@/features/account/queries";
import {
  compactNavPrefs,
  isDefaultNavPrefs,
  parseNavPrefs,
  type NavPrefs,
} from "@/components/layout/nav-prefs";
import { track } from "@/lib/analytics/client";
import { createClient } from "@/lib/supabase/client";

/**
 * The menu an owner sets as a worker's default (32.1, worker_nav_defaults):
 * the owner edits it in the worker's "Their environment"; the worker's app
 * uses it until they change their own menu. Before the migration of 32.1 the
 * table is missing and every read is simply "no default".
 */

export const navDefaultKeys = {
  of: (userId: string, workerId: string) => ["account", userId, "worker-nav-default", workerId] as const,
};

async function fetchNavDefault(workerId: string): Promise<NavPrefs | null> {
  const { data, error } = await createClient()
    .from("worker_nav_defaults")
    .select("prefs")
    .eq("worker_id", workerId)
    .maybeSingle();
  if (error || !data) return null;
  const prefs = parseNavPrefs(data.prefs);
  return isDefaultNavPrefs(prefs) ? null : prefs;
}

/** A worker's default menu (null = none); RLS lets the owner and the worker read it. */
export function useWorkerNavDefault(workerId: string | null) {
  const { user } = useSession();
  return useQuery({
    queryKey: navDefaultKeys.of(user.id, workerId ?? ""),
    queryFn: () => fetchNavDefault(workerId!),
    enabled: Boolean(workerId),
    staleTime: 5 * 60_000,
  });
}

export function useSaveWorkerNavDefault(workerId: string) {
  const { user } = useSession();
  const owner = useOwnedSpaceId();
  const queryClient = useQueryClient();
  const key = navDefaultKeys.of(user.id, workerId);
  return useMutation({
    mutationFn: async (next: NavPrefs) => {
      const prefs = parseNavPrefs(next);
      const { error } = await createClient()
        .from("worker_nav_defaults")
        .upsert(
          { worker_id: workerId, owner_id: owner, prefs: compactNavPrefs(prefs) },
          { onConflict: "worker_id" },
        );
      if (error) throw error;
      track("worker_nav_default_saved", {
        mode: prefs.mode,
        hidden: prefs.hidden.length,
        pinned: prefs.pinned.length,
        reset: isDefaultNavPrefs(prefs),
      });
      return prefs;
    },
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NavPrefs | null>(key);
      queryClient.setQueryData<NavPrefs | null>(key, isDefaultNavPrefs(next) ? null : next);
      return { previous };
    },
    onError: (_error, _next, context) => {
      queryClient.setQueryData(key, context?.previous ?? null);
    },
  });
}

"use client";

import { createContext, useContext, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { writeLocaleCookie } from "@/i18n/locale-cookie";
import type { Locale } from "@/i18n/locales";
import { createClient } from "@/lib/supabase/client";
import {
  USER_SETTINGS_COLUMNS,
  type UserSettings,
  type UserSettingsPatch,
} from "@/lib/user-settings";
import type { PlanSnapshot } from "@/features/plan/plan";
import { signOutEverywhereInTab } from "./client-state";
import type { SpaceMembership } from "./spaces";
import {
  PROFILE_COLUMNS,
  type AppRole,
  type Profile,
  type SessionUser,
  type WorkerAccount,
} from "./types";
import { endTracking, track } from "@/lib/analytics/client";
import { clientOps } from "@/lib/ops-client";
import { updateSettings } from "@/features/settings/ops";

export const accountKeys = {
  profile: (userId: string) => ["account", userId, "profile"] as const,
  settings: (userId: string) => ["account", userId, "settings"] as const,
};

export const SessionContext = createContext<{
  user: SessionUser;
  roles: AppRole[];
  /** Set when the active space is a company the account works for; it then gets the worker environment. */
  worker: WorkerAccount | null;
  /** The active space (whose data the app shows). */
  spaceId: string;
  /** The currency of a company the account added (38.1) when it is active; else null. */
  companyCurrency?: string | null;
  /** The own space first, then every company the account works for. */
  spaces: SpaceMembership[];
  /** "All companies" (36.6): the dashboard, Tasks, Calendar and the bell show every company. */
  allSpaces?: boolean;
  /** The workspace's plan as loaded when the app started; usePlan() keeps it current. */
  plan: PlanSnapshot;
  /** The showcase (27.4): the app's owner or an admin with the mode on, or its stage account. */
  showcase: "presenter" | "stage" | null;
  /** WORKER_BILLING_VISIBLE (28.1): the app shows what workers cost. */
  workerBilling: boolean;
} | null>(null);

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside <SessionProvider>");
  return session;
}

/**
 * The company the account owns and works in now, as the owner id of its
 * workers, groups and invites (38.1): the account's own space, or a company
 * it added. In a company it works for, the account's own id as before.
 */
export function useOwnedSpaceId(): string {
  const { user, worker, spaceId } = useSession();
  return worker ? user.id : spaceId;
}

/** Seeded by the app layout, so it is never pending on screen. */
export function useProfile(): Profile {
  const { user } = useSession();
  const { data } = useQuery({
    queryKey: accountKeys.profile(user.id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", user.id)
        .single();
      if (error) throw error;
      return data;
    },
    staleTime: Infinity,
  });
  return data!;
}

/** The database is the source of truth; this is its cached copy. */
export function useUserSettings(): UserSettings {
  const { user } = useSession();
  const { data } = useQuery({
    queryKey: accountKeys.settings(user.id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("user_settings")
        .select(USER_SETTINGS_COLUMNS)
        .eq("user_id", user.id)
        .single();
      if (error) throw error;
      return data;
    },
    staleTime: Infinity,
  });
  return data!;
}

/** Saves settings immediately, shows them optimistically and rolls back on failure. */
export function useUpdateSettings() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const key = accountKeys.settings(user.id);

  return useMutation({
    mutationFn: (patch: UserSettingsPatch) =>
      updateSettings(clientOps(), { userId: user.id, patch }),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<UserSettings>(key);
      if (previous) queryClient.setQueryData<UserSettings>(key, { ...previous, ...patch });
      if (patch.locale) {
        writeLocaleCookie(patch.locale as Locale);
        startTransition(() => router.refresh());
      }
      return { previous };
    },
    onError: (_error, patch, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
        if (patch.locale) {
          writeLocaleCookie(context.previous.locale as Locale);
          startTransition(() => router.refresh());
        }
      }
    },
    onSuccess: (row) => {
      queryClient.setQueryData(key, row);
    },
  });
}

export type ProfilePatch = Partial<
  Pick<
    Profile,
    | "username"
    | "display_name"
    | "avatar_url"
    | "industry"
    | "onboarding_completed_at"
    | "tour_completed_at"
    | "tutorial"
    | "notes_intro_seen_at"
    | "nps_snoozed_until"
    | "company_name"
    | "company_logo_url"
    | "nps_dismiss_streak"
  >
>;

export function useUpdateProfile() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = accountKeys.profile(user.id);

  return useMutation({
    mutationFn: async (patch: ProfilePatch) => {
      const { data, error } = await createClient()
        .from("profiles")
        .update(patch)
        .eq("id", user.id)
        .select(PROFILE_COLUMNS)
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (row) => queryClient.setQueryData(key, row),
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  /** `target`: where the tab goes after signing out (the login page by default). */
  return async (target?: string) => {
    track("signed_out", {});
    // The queue reaches the server while the session still exists; only then
    // does the session end (a beacon could leave after it, without cookies).
    await endTracking();
    return signOutEverywhereInTab(queryClient, target);
  };
}

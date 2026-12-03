"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { usernameProblem } from "./username";

export type UsernameAvailability =
  | "unchanged"
  | "empty"
  | "invalid"
  | "checking"
  | "available"
  | "taken"
  | "error";

/**
 * Whether the name being typed is free (username_available, 350 ms after the
 * last key): the account's own name is "unchanged", a name breaking the rules
 * "invalid" without asking the database.
 */
export function useUsernameAvailability(value: string, current: string | null): UsernameAvailability {
  const debounced = useDebouncedValue(value, 350);
  const valid = value !== "" && usernameProblem(value) === null;
  const unchanged = value === (current ?? "");
  const { data, isError } = useQuery({
    queryKey: ["username-available", debounced],
    queryFn: async () => {
      const { data, error } = await createClient().rpc("username_available", {
        _username: debounced,
      });
      if (error) throw error;
      return data;
    },
    enabled: valid && !unchanged && debounced === value,
    staleTime: 30_000,
    retry: false,
  });

  if (unchanged) return "unchanged";
  if (value === "") return "empty";
  if (!valid) return "invalid";
  if (isError) return "error";
  if (debounced !== value || data === undefined) return "checking";
  return data ? "available" : "taken";
}

/** Three free names for a taken one (username_suggestions), only while it is taken. */
export function useUsernameSuggestions(value: string, enabled: boolean): string[] {
  const { data } = useQuery({
    queryKey: ["username-suggestions", value],
    queryFn: async () => {
      const { data, error } = await createClient().rpc("username_suggestions", { _wanted: value });
      if (error) throw error;
      return (data ?? []).slice(0, 3);
    },
    enabled: enabled && value !== "",
    staleTime: 30_000,
    retry: false,
  });
  return enabled ? (data ?? []) : [];
}

/** What a failed save of the username says (the database's error codes). */
export function usernameSaveProblem(error: {
  code?: string;
  message?: string;
}): "taken" | "cooldown" | "notAllowed" | null {
  if (error.code === "23505") return "taken";
  if (error.message?.includes("username_cooldown")) return "cooldown";
  if (error.message?.includes("username_not_allowed")) return "notAllowed";
  return null;
}

export const usernameMetaKey = (userId: string) => ["account", userId, "username-meta"] as const;

export type UsernameMeta = {
  /** The database picked the name; the first change away from it is free. */
  generated: boolean;
  /** Grady still says once that the account got a username (accounts from before 34.4). */
  noticePending: boolean;
};

/**
 * Where the own username came from, read apart from the profile so the rest
 * of the app never waits for (or breaks on) it. Null while loading or when
 * it cannot be read.
 */
export function useUsernameMeta(userId: string): UsernameMeta | null {
  const { data } = useQuery({
    queryKey: usernameMetaKey(userId),
    queryFn: async (): Promise<UsernameMeta | null> => {
      const { data, error } = await createClient()
        .from("profiles")
        .select("username_generated, username_notice_pending")
        .eq("id", userId)
        .maybeSingle();
      if (error || !data) return null;
      return { generated: data.username_generated, noticePending: data.username_notice_pending };
    },
    staleTime: Infinity,
    retry: false,
  });
  return data ?? null;
}

/** Grady said it: the notice never comes back (the database lets the client only switch it off). */
export function useDismissUsernameNotice(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await createClient()
        .from("profiles")
        .update({ username_notice_pending: false })
        .eq("id", userId);
      if (error) throw error;
    },
    onMutate: () => {
      queryClient.setQueryData<UsernameMeta | null>(usernameMetaKey(userId), (meta) =>
        meta ? { ...meta, noticePending: false } : meta,
      );
    },
  });
}

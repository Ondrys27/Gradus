import "server-only";
import { cookies } from "next/headers";
import { track } from "@/lib/analytics/track";
import { createClient } from "@/lib/supabase/server";
import {
  ACTIVE_SPACE_COOKIE,
  ACTIVE_SPACE_MAX_AGE,
  ALL_SPACES_VIEW,
  SPACE_VIEW_COOKIE,
  isSpaceId,
} from "../space-cookie";

export type SwitchResult = "ok" | "unauthenticated" | "notFound";

const COOKIE_OPTIONS = {
  path: "/",
  maxAge: ACTIVE_SPACE_MAX_AGE,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  httpOnly: false,
} as const;

/**
 * Makes `space` the active space of this browser: checks with the user's own
 * client that the account belongs there (is_space_member: its own space or a
 * company it actively works for) and keeps the choice in the cookie the
 * Supabase clients send along. A space the account is not in is "notFound",
 * the same answer as a space that does not exist, so nothing is given away.
 * The cookie is readable by the page (the browser client names the space
 * too); the database checks it on every request anyway.
 */
export async function switchSpace(
  space: unknown,
  via: "switcher" | "link" | "all_spaces" | "created",
): Promise<SwitchResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (typeof userId !== "string" || !userId) return "unauthenticated";
  if (!isSpaceId(space)) return "notFound";

  const [member, current, spaces] = await Promise.all([
    supabase.rpc("is_space_member", { _space: space }),
    supabase.rpc("current_workspace_id"),
    supabase.rpc("my_spaces"),
  ]);
  if (member.error) throw member.error;
  if (member.data !== true) return "notFound";
  // An archived company (38.1) is out of the switcher: the same answer as none.
  const listed = (spaces.data ?? []) as Array<{ space_id: string; role: string }>;
  if (!spaces.error && !listed.some((row) => row.space_id === space)) return "notFound";
  const owned = (id: unknown) =>
    id === userId || listed.some((row) => row.space_id === id && row.role === "owner");

  const store = await cookies();
  const fromAll = store.get(SPACE_VIEW_COOKIE)?.value === ALL_SPACES_VIEW;
  store.set(ACTIVE_SPACE_COOKIE, space, COOKIE_OPTIONS);
  // One company again: "All companies" (36.6) ends with every switch.
  if (fromAll) store.delete(SPACE_VIEW_COOKIE);

  if (current.data && (current.data !== space || fromAll)) {
    await track(
      "space_switched",
      {
        to: owned(space) ? "own" : "foreign",
        from: fromAll ? "all" : owned(current.data) ? "own" : "foreign",
        spaces: Math.min(spaces.data?.length ?? 1, 50),
        via,
      },
      { userId },
    );
  }
  return "ok";
}

/**
 * "All companies" (36.6): only for an account in more than one company (the
 * switcher offers it only then). The active space stays as it is; the view
 * cookie tells the app to show the person's tasks, dates and notifications of
 * every company, each read with that company's rights.
 */
export async function enterAllSpaces(): Promise<SwitchResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (typeof userId !== "string" || !userId) return "unauthenticated";
  const [spaces, current] = await Promise.all([
    supabase.rpc("my_spaces"),
    supabase.rpc("current_workspace_id"),
  ]);
  if (spaces.error) throw spaces.error;
  const count = spaces.data?.length ?? 0;
  if (count < 2) return "notFound";

  const store = await cookies();
  const already = store.get(SPACE_VIEW_COOKIE)?.value === ALL_SPACES_VIEW;
  store.set(SPACE_VIEW_COOKIE, ALL_SPACES_VIEW, COOKIE_OPTIONS);
  if (!already) {
    await track(
      "space_switched",
      {
        to: "all",
        from: current.data === userId ? "own" : "foreign",
        spaces: Math.min(count, 50),
        via: "switcher",
      },
      { userId },
    );
  }
  return "ok";
}

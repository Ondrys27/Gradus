"use server";

import { cookies } from "next/headers";
import { track } from "@/lib/analytics/track";
import { createClient } from "@/lib/supabase/server";
import type { SpaceCreateBlock } from "./create-space";
import { createSpace, renameSpace, spaceEligibility, type CreateSpaceError } from "./server/create-space";
import { switchSpace } from "./server/switch-space";
import { ACTIVE_SPACE_COOKIE, ACTIVE_SPACE_MAX_AGE, isSpaceId } from "./space-cookie";

/**
 * Own companies (38.1): add one from the switcher, rename, archive and bring
 * back (Settings → Company). The person always comes from the session; the
 * database checks the owner again in every function.
 */

async function signedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  return typeof userId === "string" && userId ? { supabase, userId } : null;
}

export type SpaceEligibility =
  | { ok: true; allowed: true; owned: number; cap: number }
  | { ok: true; allowed: false; reason: SpaceCreateBlock; owned: number; cap: number }
  | { ok: false };

/** Whether "Add a company" may go ahead now (the dialog asks before it shows the form). */
export async function loadSpaceEligibility(): Promise<SpaceEligibility> {
  const session = await signedIn();
  if (!session) return { ok: false };
  try {
    const result = await spaceEligibility(session.supabase, session.userId);
    if (!result) return { ok: false };
    const { verdict, owned, cap } = result;
    return verdict.allowed
      ? { ok: true, allowed: true, owned, cap }
      : { ok: true, allowed: false, reason: verdict.reason, owned, cap };
  } catch (error) {
    console.error("[spaces] eligibility failed", error);
    return { ok: false };
  }
}

/**
 * Adds the company and makes it the active one (the client reloads into it
 * and shows its short introduction).
 */
export async function createSpaceAction(
  input: unknown,
): Promise<{ ok: true; spaceId: string } | { ok: false; error: CreateSpaceError | "unauthenticated" }> {
  const session = await signedIn();
  if (!session) return { ok: false, error: "unauthenticated" };
  const result = await createSpace(session.supabase, session.userId, input, "switcher");
  if (!result.ok) return result;
  const switched = await switchSpace(result.spaceId, "created").catch(() => "notFound" as const);
  if (switched !== "ok") console.error("[spaces] switching into the new company failed", switched);
  return { ok: true, spaceId: result.spaceId };
}

export async function renameSpaceAction(
  spaceId: string,
  name: string,
  via: "settings" | "offer" | "menu",
): Promise<{ ok: true; name: string } | { ok: false; error: "invalid" | "notFound" | "failed" | "unauthenticated" }> {
  const session = await signedIn();
  if (!session) return { ok: false, error: "unauthenticated" };
  if (!isSpaceId(spaceId)) return { ok: false, error: "notFound" };
  return renameSpace(session.supabase, session.userId, spaceId, name, via);
}

/**
 * Archives an added company. When it was the active one, the browser goes
 * back to the account's own space (the client reloads).
 */
export async function archiveSpaceAction(
  spaceId: string,
): Promise<{ ok: true } | { ok: false; error: "notFound" | "personal" | "failed" | "unauthenticated" }> {
  const session = await signedIn();
  if (!session) return { ok: false, error: "unauthenticated" };
  if (!isSpaceId(spaceId)) return { ok: false, error: "notFound" };
  const { error } = await session.supabase.rpc("space_archive", { _space: spaceId });
  if (error) {
    if (error.message.includes("space_personal")) return { ok: false, error: "personal" };
    if (error.code === "P0002") return { ok: false, error: "notFound" };
    console.error("[spaces] archiving failed", error.message);
    return { ok: false, error: "failed" };
  }
  const store = await cookies();
  if (store.get(ACTIVE_SPACE_COOKIE)?.value === spaceId) {
    store.set(ACTIVE_SPACE_COOKIE, session.userId, {
      path: "/",
      maxAge: ACTIVE_SPACE_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: false,
    });
  }
  await track("space_archived", {}, { userId: session.userId });
  return { ok: true };
}

export async function restoreSpaceAction(
  spaceId: string,
): Promise<{ ok: true } | { ok: false; error: "notFound" | "expired" | "failed" | "unauthenticated" }> {
  const session = await signedIn();
  if (!session) return { ok: false, error: "unauthenticated" };
  if (!isSpaceId(spaceId)) return { ok: false, error: "notFound" };
  const { error } = await session.supabase.rpc("space_restore", { _space: spaceId });
  if (error) {
    if (error.message.includes("restore_expired")) return { ok: false, error: "expired" };
    if (error.code === "P0002") return { ok: false, error: "notFound" };
    console.error("[spaces] restoring failed", error.message);
    return { ok: false, error: "failed" };
  }
  await track("space_restored", {}, { userId: session.userId });
  return { ok: true };
}

/** The archived companies for Settings → Company. */
export async function loadArchivedSpaces(): Promise<
  Array<{ spaceId: string; name: string | null; archivedAt: string; restorable: boolean }>
> {
  const session = await signedIn();
  if (!session) return [];
  const { data, error } = await session.supabase.rpc("my_archived_spaces");
  if (error) {
    console.error("[spaces] archived list failed", error.message);
    return [];
  }
  return (data ?? []).map((row) => ({
    spaceId: row.space_id,
    name: row.company_name,
    archivedAt: row.archived_at,
    restorable: row.restorable,
  }));
}

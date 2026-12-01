import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect, RedirectType } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  ADMIN_DEVICE_COOKIE,
  ADMIN_PATH_HEADER,
  adminLoginUrl,
  claimsMayEnterAdmin,
  parseSessionStatus,
} from "../access";
import {
  adminCan,
  adminCanNow,
  type AdminFactor,
  type AdminLevel,
  type AdminPower,
  type AdminRole,
} from "../roles";

export type AdminContext = {
  userId: string;
  /** Owner or admin: both pass the gate; what each may do is in roles.ts. */
  role: AdminRole;
  /** Full or limited (the owner is always full), read by the database on every request. */
  level: AdminLevel;
  /** When the 8-hour limit ends the admin session, ISO. */
  expiresAt: string;
  /**
   * How the session was opened (step 32.4): with the code, or on a trusted
   * device with the password only. The sensitive powers (CODE_POWERS) want the code.
   */
  factor: AdminFactor;
};

/**
 * Role owner or admin, second factor (aal2) and a live admin session, checked
 * by the database from the signed token. Null for anyone else; never says why.
 */
export const adminAccess = cache(
  async (activity: boolean = false): Promise<AdminContext | null> => {
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getClaims();
      const claims = data?.claims;
      const trustedDevice = (await cookies()).has(ADMIN_DEVICE_COOKIE);
      if (!claimsMayEnterAdmin(claims, { trustedDevice })) return null;
      const { data: touched, error } = await supabase.rpc("admin_session_touch", {
        _activity: activity,
      });
      if (error) {
        console.error("[admin] session check failed", error.message);
        return null;
      }
      const session = parseSessionStatus(touched);
      if (
        session.status !== "ok" ||
        session.userId !== claims?.sub ||
        !session.expiresAt ||
        !session.role
      ) {
        return null;
      }
      return {
        userId: session.userId,
        role: session.role,
        level: session.level,
        expiresAt: session.expiresAt,
        factor: session.factor,
      };
    } catch (error) {
      console.error("[admin] session check threw", error);
      return null;
    }
  },
);

/**
 * The first line of every page and layout of the administration. Anyone else
 * (or a session that ended since the middleware let the request in) goes to
 * the sign-in, which continues to this page afterwards.
 */
export async function requireAdmin(activity = false): Promise<AdminContext> {
  const context = await adminAccess(activity);
  if (!context) {
    const path = (await headers()).get(ADMIN_PATH_HEADER);
    redirect(adminLoginUrl(path), RedirectType.replace);
  }
  return context;
}

/**
 * A page or action only some may use (roles.ts: the owner, and a full admin
 * for everything but the Administrators section). Anyone else gets the
 * ordinary 404, the same as an address that does not exist.
 */
export async function requireAdminPower(what: AdminPower, activity = false): Promise<AdminContext> {
  const context = await requireAdmin(activity);
  if (!adminCan(context, what)) notFound();
  return context;
}

/**
 * For server actions: the context only when the role and level may do `what`
 * now (the sensitive powers not from a trusted device without the code).
 */
export async function adminAccessFor(what: AdminPower): Promise<AdminContext | null> {
  const context = await adminAccess(true);
  return context && adminCanNow(context, what) ? context : null;
}

/** For route handlers: the same 404 as an unknown address. */
export function adminNotFound(): Response {
  return new Response("Not Found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/** Whether an account holds the owner or the admin role; nobody else gets past the password. */
export async function isAdminAccount(userId: string): Promise<boolean> {
  const admin = createAdminClient();
  const results = await Promise.all(
    (["owner", "admin"] as const).map((role) =>
      admin.rpc("has_role", { _user_id: userId, _role: role }),
    ),
  );
  for (const { error } of results) {
    if (error) console.error("[admin] role check failed", error.message);
  }
  return results.some(({ data }) => data === true);
}

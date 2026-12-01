import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ADMIN_DEVICE_COOKIE,
  ADMIN_PATH,
  parseTrustedDeviceCookie,
  sessionIdOfToken,
  TRUSTED_DEVICE_DAYS,
  trustedDeviceCookieValue,
} from "../access";
import { browserLabel } from "../client-info";

/**
 * Trusted devices of the administration (step 32.4). The owner switches them
 * on (off by default); then the code step may remember the browser for 7
 * days: a random 32-byte token in an httpOnly cookie under /admin, its
 * SHA-256 in admin_trusted_devices. A sign-in there still asks for the
 * password; with the cookie the server opens the admin session without the
 * code (admin_trusted_session_open), which the gate accepts while the switch
 * is on and the device is live. Sensitive actions still want the code.
 */

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Whether the owner has switched trusted devices on (off without a row). */
export async function trustedDevicesEnabled(): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("admin_trusted_devices_enabled");
  if (error) {
    console.error("[admin] trusted devices switch unreadable", error.message);
    return false;
  }
  return data === true;
}

/** Right after a verified code: remember this browser for 7 days. False when the switch is off. */
export async function trustThisDevice(input: {
  userId: string;
  userAgent: string | null;
  ipHash: string;
}): Promise<boolean> {
  const token = randomBytes(32).toString("base64url");
  const { data, error } = await createAdminClient().rpc("admin_trusted_device_add", {
    _user_id: input.userId,
    _token_hash: hashToken(token),
    // The browser and device class ("safari/desktop"), never the User-Agent.
    _label: browserLabel(input.userAgent),
    _ip_hash: input.ipHash,
  });
  if (error || !data) {
    if (error?.code !== "42501") console.error("[admin] trusting the device failed", error?.message);
    return false;
  }
  (await cookies()).set(ADMIN_DEVICE_COOKIE, trustedDeviceCookieValue(data, token), {
    path: ADMIN_PATH,
    maxAge: TRUSTED_DEVICE_DAYS * 24 * 60 * 60,
    httpOnly: true,
    // Lax, not strict: a link to the administration from an e-mail must carry it. It only
    // ever opens a session after the right password, so a cross-site request gains nothing.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return true;
}

/**
 * After the password: when this browser holds a live trusted device of the
 * account, open the admin session for the new session without the code.
 */
export async function openTrustedSession(userId: string, accessToken: string): Promise<boolean> {
  const device = parseTrustedDeviceCookie((await cookies()).get(ADMIN_DEVICE_COOKIE)?.value);
  const sessionId = sessionIdOfToken(accessToken);
  if (!device || !sessionId) return false;
  const { data, error } = await createAdminClient().rpc("admin_trusted_session_open", {
    _user_id: userId,
    _session_id: sessionId,
    _device_id: device.deviceId,
    _token_hash: hashToken(device.token),
  });
  if (error) {
    console.error("[admin] opening a trusted session failed", error.message);
    return false;
  }
  return data === true;
}

/** The device this browser holds, to mark it in the list ("this device"). */
export async function currentDeviceId(): Promise<string | null> {
  return parseTrustedDeviceCookie((await cookies()).get(ADMIN_DEVICE_COOKIE)?.value)?.deviceId ?? null;
}

/** Forget the device in this browser (after removing it, or switching the feature off). */
export async function forgetThisDevice(): Promise<void> {
  const store = await cookies();
  if (store.has(ADMIN_DEVICE_COOKIE)) store.delete({ name: ADMIN_DEVICE_COOKIE, path: ADMIN_PATH });
}

export type TrustedDeviceRow = {
  id: string;
  userId: string;
  label: string | null;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

/** Live devices: one's own, or everyone's for the owner. Newest first. */
export async function loadTrustedDevices(scope: { userId: string } | "all"): Promise<TrustedDeviceRow[]> {
  let query = createAdminClient()
    .from("admin_trusted_devices")
    .select("id, user_id, label, created_at, expires_at, last_used_at, revoked_at")
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  if (scope !== "all") query = query.eq("user_id", scope.userId);
  const { data, error } = await query;
  if (error) throw new Error(`admin_trusted_devices: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    label: row.label,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
  }));
}

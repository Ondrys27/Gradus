/**
 * Rules of access to the administration that need no database: addresses,
 * the shape of the signed token, the attempt limit and the idle timer. The
 * database function admin_session_touch() makes the final decision.
 */

import { safeNextPath, type NextPathScope } from "@/lib/auth/routes";
import {
  parseAdminLevel,
  parseAdminRole,
  type AdminFactor,
  type AdminLevel,
  type AdminRole,
} from "./roles";

export const ADMIN_PATH = "/admin";
export const ADMIN_LOGIN_PATH = "/admin/prihlaseni";
/** An invitation link: /admin/pozvanka/<token>, open to anyone like the sign-in. */
export const ADMIN_INVITE_PATH = "/admin/pozvanka";
/**
 * The page path the middleware hands to the server guard of an admin page
 * (set on every request it lets through), so the guard can send an expired
 * session back to the sign-in with the same `next`.
 */
export const ADMIN_PATH_HEADER = "x-gradus-admin-path";

export const ADMIN_IDLE_MS = 30 * 60_000;
export const ADMIN_MAX_SESSION_MS = 8 * 60 * 60_000;
/** Password and code must follow each other within this time. */
export const ADMIN_FRESH_SIGN_IN_SECONDS = 10 * 60;
/** How often the open page tells the server the owner is still working. */
export const ADMIN_HEARTBEAT_MS = 5 * 60_000;

export const ADMIN_MAX_FAILURES = 5;
export const ADMIN_LOCKOUT_MS = 15 * 60_000;
/** How far back attempts are read; enough to see any lock still running. */
export const ADMIN_ATTEMPTS_LOOKBACK_MS = 60 * 60_000;

export type AdminSessionStatus = "ok" | "denied" | "idle" | "expired" | "ended";

export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`);
}

export function isAdminLoginPath(pathname: string): boolean {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return clean === ADMIN_LOGIN_PATH;
}

export function isAdminInvitePath(pathname: string): boolean {
  return pathname === ADMIN_INVITE_PATH || pathname.startsWith(`${ADMIN_INVITE_PATH}/`);
}

/** The pages anyone may open: the sign-in and invitation links. */
export function isAdminPublicPath(pathname: string): boolean {
  return isAdminLoginPath(pathname) || isAdminInvitePath(pathname);
}

/** After the sign-in: any administration page except the sign-in and invitations. */
export const ADMIN_NEXT_SCOPE: NextPathScope = {
  accepts: (pathname) => isAdminPath(pathname) && !isAdminPublicPath(pathname),
  fallback: ADMIN_PATH,
};

/** Where the sign-in continues: a relative path inside the administration, else /admin. */
export function safeAdminNextPath(next: string | null | undefined): string {
  return safeNextPath(next, ADMIN_NEXT_SCOPE);
}

/** The sign-in page, remembering which administration page was asked for. */
export function adminLoginUrl(next?: string | null): string {
  const target = safeAdminNextPath(next);
  return target === ADMIN_PATH
    ? ADMIN_LOGIN_PATH
    : `${ADMIN_LOGIN_PATH}?next=${encodeURIComponent(target)}`;
}

type AmrEntry = { method: string; timestamp: number };
export type AdminClaims = {
  sub?: string;
  aal?: string;
  session_id?: string;
  email?: string;
  amr?: unknown;
};

function amrEntries(amr: unknown): AmrEntry[] {
  if (!Array.isArray(amr)) return [];
  return amr.filter(
    (entry): entry is AmrEntry =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as AmrEntry).method === "string" &&
      typeof (entry as AmrEntry).timestamp === "number",
  );
}

/** Seconds since `method` was last used in this session, or null. */
function methodAge(claims: AdminClaims, method: string, nowSeconds: number): number | null {
  const times = amrEntries(claims.amr)
    .filter((entry) => entry.method === method)
    .map((entry) => entry.timestamp);
  return times.length ? nowSeconds - Math.max(...times) : null;
}

/**
 * The token alone can already say no: no user, or no second factor and no
 * trusted device's cookie (step 32.4). Saves the database call for nearly
 * every stranger; a yes still goes to the database, which decides whether a
 * session without the code was opened for a live trusted device.
 */
export function claimsMayEnterAdmin(
  claims: AdminClaims | null | undefined,
  options: { trustedDevice?: boolean } = {},
): boolean {
  if (!claims?.sub || !claims?.session_id) return false;
  return claims.aal === "aal2" || Boolean(options.trustedDevice);
}

/**
 * Trusted devices (step 32.4): the browser keeps `<device id>.<token>` for 7
 * days (httpOnly, only under /admin); the database has the token's SHA-256.
 * The password is still asked for; the code is not, while the owner's switch
 * is on and the device is live.
 */
export const ADMIN_DEVICE_COOKIE = "gradus-admin-device";
export const TRUSTED_DEVICE_DAYS = 7;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function trustedDeviceCookieValue(deviceId: string, token: string): string {
  return `${deviceId}.${token}`;
}

/** The device and token of the cookie, or null for anything else. */
export function parseTrustedDeviceCookie(value: string | null | undefined): { deviceId: string; token: string } | null {
  if (!value) return null;
  const dot = value.indexOf(".");
  if (dot < 0) return null;
  const deviceId = value.slice(0, dot);
  const token = value.slice(dot + 1);
  if (!UUID.test(deviceId) || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return { deviceId: deviceId.toLowerCase(), token };
}

/** The session id inside an access token (its middle part), or null. */
export function sessionIdOfToken(accessToken: string): string | null {
  const payload = accessToken.split(".")[1];
  if (!payload) return null;
  try {
    // atob, not Buffer: the middleware (edge runtime) imports this file too.
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const json = JSON.parse(new TextDecoder().decode(bytes)) as { session_id?: unknown };
    return typeof json.session_id === "string" && UUID.test(json.session_id) ? json.session_id : null;
  } catch {
    return null;
  }
}

/** The password was entered on the admin sign-in page a moment ago, in this session. */
export function isFreshPasswordSession(
  claims: AdminClaims | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!claims?.sub) return false;
  const age = methodAge(claims, "password", nowSeconds);
  return age !== null && age >= -60 && age <= ADMIN_FRESH_SIGN_IN_SECONDS;
}

/** The code was entered a moment ago, in this session (adding a backup device). */
export function isFreshTotpSession(
  claims: AdminClaims | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!claims?.sub || claims.aal !== "aal2") return false;
  const age = methodAge(claims, "totp", nowSeconds);
  return age !== null && age >= -60 && age <= ADMIN_FRESH_SIGN_IN_SECONDS;
}

/**
 * The invitation was accepted a moment ago by this very account: the link's
 * page is still in the middle of that sign-in (the backup step), because the
 * code step's new session cookies make Next.js render the page again.
 */
export function isFreshInviteAcceptance(
  invite: { accepted_by: string | null; accepted_at: string | null } | null | undefined,
  userId: string,
  nowMs = Date.now(),
): boolean {
  if (!invite?.accepted_at || !userId || invite.accepted_by !== userId) return false;
  const age = nowMs - new Date(invite.accepted_at).getTime();
  return Number.isFinite(age) && age >= -60_000 && age <= ADMIN_FRESH_SIGN_IN_SECONDS * 1000;
}

/**
 * The backup offer after the very first code: set by the code step (mode
 * "enroll") the moment the first authenticator is verified, cleared once the
 * person decides (skip, a backup device, or an ordinary sign-in). Only while
 * it is open does the sign-in page skip its redirect for a live admin
 * session, and only in the answer of a server action, so the offer is not
 * replaced by /admin in the same answer that set the new session cookies.
 */
export const ADMIN_BACKUP_OFFER_COOKIE = "gradus-admin-backup-offer";
export const ADMIN_BACKUP_OFFER_SECONDS = 5 * 60;

/** The cookie's value: whose offer and when it opened. */
export function backupOfferValue(userId: string, nowMs = Date.now()): string {
  return `${userId}.${nowMs}`;
}

/** The offer is this account's and opened within the last few minutes. */
export function isBackupOfferOpen(
  value: string | null | undefined,
  userId: string,
  nowMs = Date.now(),
): boolean {
  if (!value || !userId) return false;
  const dot = value.lastIndexOf(".");
  if (dot < 1 || value.slice(0, dot) !== userId) return false;
  const stamp = value.slice(dot + 1);
  if (!/^\d{1,16}$/.test(stamp)) return false;
  const age = nowMs - Number(stamp);
  return age >= -60_000 && age <= ADMIN_BACKUP_OFFER_SECONDS * 1000;
}

export type LoginAttempt = { at: Date | string; success: boolean };

/**
 * When the pause after too many wrong attempts ends, or null when there is
 * none. Five failures within 15 minutes start a 15-minute pause; a complete
 * sign-in (password and code) clears the count. Attempts during a pause are
 * refused before they are recorded, so they never extend it.
 */
export function lockedUntil(
  attempts: readonly LoginAttempt[],
  now: Date = new Date(),
  limits: { maxFailures: number; lockoutMs: number } = {
    maxFailures: ADMIN_MAX_FAILURES,
    lockoutMs: ADMIN_LOCKOUT_MS,
  },
): Date | null {
  const sorted = attempts
    .map((attempt) => ({ at: new Date(attempt.at).getTime(), success: attempt.success }))
    .filter((attempt) => Number.isFinite(attempt.at))
    .sort((a, b) => a.at - b.at);
  let failures: number[] = [];
  let lockEnd = 0;
  for (const attempt of sorted) {
    if (attempt.at < lockEnd) continue;
    if (attempt.success) {
      failures = [];
      continue;
    }
    failures = failures.filter((at) => attempt.at - at < limits.lockoutMs);
    failures.push(attempt.at);
    if (failures.length >= limits.maxFailures) {
      lockEnd = attempt.at + limits.lockoutMs;
      failures = [];
    }
  }
  return lockEnd > now.getTime() ? new Date(lockEnd) : null;
}

/** Whole minutes left of a pause, at least one. */
export function minutesLeft(until: Date, now: Date = new Date()): number {
  return Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000));
}

export type IdleStep = "end" | "heartbeat" | "wait";

/**
 * What the open administration does on each tick: leave after 30 minutes
 * without input or at the 8-hour limit, tell the server about recent input
 * now and then, otherwise nothing.
 */
export function idleStep(input: {
  now: number;
  lastActivity: number;
  lastHeartbeat: number;
  expiresAt: number;
}): IdleStep {
  if (input.now >= input.expiresAt) return "end";
  if (input.now - input.lastActivity >= ADMIN_IDLE_MS) return "end";
  if (
    input.lastActivity > input.lastHeartbeat &&
    input.now - input.lastHeartbeat >= ADMIN_HEARTBEAT_MS
  ) {
    return "heartbeat";
  }
  return "wait";
}

export function parseSessionStatus(data: unknown): {
  status: AdminSessionStatus;
  userId: string | null;
  role: AdminRole | null;
  /** The owner is always full; an administrator without a level is limited. */
  level: AdminLevel;
  /** The code, or a trusted device (step 32.4); a session without the field had the code. */
  factor: AdminFactor;
  expiresAt: string | null;
} {
  const value = (data ?? {}) as {
    status?: unknown;
    user_id?: unknown;
    role?: unknown;
    level?: unknown;
    factor?: unknown;
    expires_at?: unknown;
  };
  const status = (["ok", "idle", "expired", "ended"] as const).find((s) => s === value.status);
  const role = parseAdminRole(value.role);
  return {
    status: status ?? "denied",
    userId: typeof value.user_id === "string" ? value.user_id : null,
    role,
    level: parseAdminLevel(role, value.level),
    factor: value.factor === "trusted" ? "trusted" : "totp",
    expiresAt: typeof value.expires_at === "string" ? value.expires_at : null,
  };
}

/** One CSV cell: quoted when needed, and never read as a formula by a spreadsheet. */
function csvCell(value: string | number | null | undefined): string {
  if (typeof value === "number") return String(value);
  let text = value === null || value === undefined ? "" : value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null)[])[],
) {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

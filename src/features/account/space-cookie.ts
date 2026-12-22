/**
 * The active space on the wire (step 22.4), without imports so the Supabase
 * clients can use it: the cookie the person's choice is kept in and the
 * header every database request names the space with.
 */

export const ACTIVE_SPACE_COOKIE = "active_space";
export const SPACE_HEADER = "x-gradus-space";
/** A year: the choice stays on this device until the person switches again. */
export const ACTIVE_SPACE_MAX_AGE = 60 * 60 * 24 * 365;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSpaceId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** The value of the active space cookie in a `document.cookie` string, when it is a space id. */
export function readSpaceCookie(cookieHeader: string | null | undefined): string | null {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== ACTIVE_SPACE_COOKIE) continue;
    let value: string;
    try {
      value = decodeURIComponent(rest.join("="));
    } catch {
      return null; // a broken escape is never a space id
    }
    return isSpaceId(value) ? value : null;
  }
  return null;
}

/** The header that tells the database which space the request is about. */
export function spaceHeaders(space: string | null | undefined): Record<string, string> {
  return isSpaceId(space) ? { [SPACE_HEADER]: space } : {};
}

/**
 * "All companies" (36.6): a view, not a space. Kept in its own cookie next to
 * the active space, which stays as it was: the sections that never mix
 * companies offer a choice, the rest of the app still acts in the active one.
 * Row level security does not read it; it only decides what the app shows.
 */
export const SPACE_VIEW_COOKIE = "space_view";
export const ALL_SPACES_VIEW = "all";

/** True when a `document.cookie` string has the "All companies" view on. */
export function readAllSpacesCookie(cookieHeader: string | null | undefined): boolean {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SPACE_VIEW_COOKIE) return rest.join("=") === ALL_SPACES_VIEW;
  }
  return false;
}

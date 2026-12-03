export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const USERNAME_PATTERN = /^[a-z0-9._]{3,20}$/;

export type UsernameProblem = "tooShort" | "tooLong" | "invalidChars" | "notAllowed";

/** Lowercases as the user types and drops spaces; other characters stay so we can explain them. */
export function normalizeUsernameInput(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "");
}

export function usernameProblem(value: string): UsernameProblem | null {
  if (/[^a-z0-9._]/.test(value)) return "invalidChars";
  if (value.length < USERNAME_MIN) return "tooShort";
  if (value.length > USERNAME_MAX) return "tooLong";
  if (usernameBlocked(value)) return "notAllowed";
  return null;
}

/** Days between two changes of a username; the old one stays reserved as long (28.1). */
export const USERNAME_CHANGE_DAYS = 30;

/**
 * When the username may change again: 30 days after the last change from a
 * previous name (profiles.username_changed_at, stamped by the database), or
 * null when it may change now. Setting the first one does not count.
 */
export function usernameUnlocksAt(changedAt: string | null | undefined, now: Date): Date | null {
  if (!changedAt) return null;
  const at = new Date(changedAt).getTime();
  if (Number.isNaN(at)) return null;
  const unlocks = at + USERNAME_CHANGE_DAYS * 86_400_000;
  return unlocks > now.getTime() ? new Date(unlocks) : null;
}

// ---------------------------------------------------------------------------
// Which names nobody may have (34.4)
//
// The same lists as username_rule_words() in
// supabase/migrations/20270101090000_username_for_everyone.sql; the schema
// test compares them, and every rule below with username_blocked().
// ---------------------------------------------------------------------------

/** The whole name (without trailing digits) may not be one of these. */
export const RESERVED_USERNAMES: readonly string[] = [
  "admin", "administrator", "admins", "root", "system", "sys", "null", "undefined",
  "none", "nobody", "nikdo", "nikoho", "everyone", "all", "here", "channel",
  "gradus", "grady", "jarvis", "support", "podpora", "help", "napoveda",
  "api", "app", "www", "web", "mail", "email", "info", "noreply", "no.reply", "no_reply",
  "postmaster", "abuse", "security", "billing", "owner", "majitel", "staff", "team",
  "official", "moderator", "mod", "anonymous", "anon", "myself", "self", "sobe", "mne",
  "test", "tester", "demo", "ukazka", "settings", "nastaveni", "login", "signup",
  "register", "registrace",
];

/** No part of the name between dots and underscores may be one of these. */
export const UNSUITABLE_USERNAME_WORDS: readonly string[] = [
  "fuck", "shit", "cunt", "bitch", "whore", "slut", "pussy", "porn", "porno", "sex", "anal",
  "nazi", "hitler", "kurva", "kokot", "pica", "pico", "prdel", "debil", "idiot", "kreten",
  "zmrd", "curak", "mrdka", "hovno", "buzna", "buzerant", "negr", "nigger", "nigga",
  "retard", "kunda",
];

/**
 * These may not appear anywhere (dots and underscores ignored). Only words
 * no ordinary name contains: "shit" is in Yoshitaka, so it is a word above.
 */
export const UNSUITABLE_USERNAME_PARTS: readonly string[] = [
  "fuck", "nigger", "kurva", "kokot", "buzerant", "hitler",
];

/** A reserved or unsuitable name (username_blocked() in the database). */
export function usernameBlocked(value: string): boolean {
  const name = value.toLowerCase();
  const core = name.replace(/[0-9._]+$/, "");
  if (RESERVED_USERNAMES.includes(name) || RESERVED_USERNAMES.includes(core)) return true;
  if (core.split(/[._]+/).some((part) => UNSUITABLE_USERNAME_WORDS.includes(part.replace(/[0-9]+$/, "")))) {
    return true;
  }
  const joined = name.replace(/[._]/g, "");
  return UNSUITABLE_USERNAME_PARTS.some((part) => joined.includes(part));
}

// ---------------------------------------------------------------------------
// From a name or an e-mail to a username (34.4)
//
// The database picks the name of every new account (profiles_username_guard,
// username_generate); this is the same rule for the tests and the screen.
// ---------------------------------------------------------------------------

/** Letters unaccent turns into others than their base letter. */
const LETTERS: Record<string, string> = {
  ł: "l", đ: "d", ð: "d", ø: "o", ß: "ss", æ: "ae", œ: "oe", þ: "th", ı: "i",
};

/**
 * Lower case without diacritics; apostrophes dropped; anything else than
 * a-z 0-9 . _ becomes a dot; runs of dots and underscores collapse to the
 * first; none at either end. "Ondřej Otava" → "ondrej.otava".
 */
export function usernameSlug(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[łđðøßæœþı]/g, (letter) => LETTERS[letter] ?? letter)
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9._]+/g, ".")
    .replace(/([._])[._]+/g, "$1")
    .replace(/^[._]+|[._]+$/g, "");
}

/** At most 20 characters: the first and the last part when longer, cut at 20 when even that is. */
export function usernameFit(value: string): string {
  if (value.length <= USERNAME_MAX) return value;
  const parts = value.split(/[._]+/);
  if (parts.length >= 2) {
    const short = `${parts[0]}.${parts[parts.length - 1]}`;
    if (short.length <= USERNAME_MAX) return short;
  }
  return value.slice(0, USERNAME_MAX).replace(/[._]+$/, "");
}

/** The part of an e-mail a name comes from: before "@" and any "+tag". */
export function emailLocalPart(email: string | null | undefined): string {
  return (email ?? "").split("@")[0]!.split("+")[0]!;
}

/** Where the name and the first number come from (username_generate()). */
export function usernameBase(input: { name?: string | null; email?: string | null }): {
  base: string;
  /** The first number to add; null = the base alone first, then 2, 3 … */
  start: number | null;
} {
  const candidates = [usernameFit(usernameSlug(input.name)), usernameFit(usernameSlug(emailLocalPart(input.email)))];
  let short: string | null = null;
  for (const candidate of candidates) {
    if (candidate.length >= USERNAME_MIN && !usernameBlocked(candidate)) return { base: candidate, start: null };
    if (short === null && candidate.length >= 1 && candidate.length <= 2 && !usernameBlocked(candidate)) {
      short = candidate;
    }
  }
  if (short !== null) return { base: short, start: short.length === 2 ? 1 : 10 };
  return { base: "user", start: null };
}

/** The base with a number, cut so the whole stays within 20 characters. */
export function numberedUsername(base: string, n: number): string {
  const suffix = String(n);
  return `${base.slice(0, USERNAME_MAX - suffix.length).replace(/[._]+$/, "")}${suffix}`;
}

/**
 * The username for an account: the name, else the e-mail, else "user"; the
 * next number while `taken` says so (ondrej.otava, ondrej.otava2 …). The
 * database also skips reserved names; `taken` stands for the accounts.
 */
export function generateUsername(
  input: { name?: string | null; email?: string | null },
  taken: (name: string) => boolean,
): string {
  const { base, start } = usernameBase(input);
  let n = start;
  for (let tries = 0; tries < 10_000; tries++) {
    const candidate = n === null ? base : numberedUsername(base, n);
    if (USERNAME_PATTERN.test(candidate) && !usernameBlocked(candidate) && !taken(candidate)) {
      return candidate;
    }
    n = n === null ? 2 : n + 1;
  }
  throw new Error("no free username");
}

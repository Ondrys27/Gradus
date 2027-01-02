import { dayKeyIn } from "@/features/pwa/offer";

/**
 * "Connect Gradus with your AI" (36.9, 38.2), the rules of the one-time
 * dashboard card without React so they can be tested; the window itself is
 * in `connect/`. The status in Settings → Connected apps shares the shape of
 * the connection.
 */

/** What the account has connected so far: ever (even revoked) and right now. */
export type ClaudeConnection = {
  /** A client was connected at some point: the wizard's step is ticked, the card never shows. */
  everConnected: boolean;
  /** The live connections, newest first. */
  active: Array<{ id: string; clientName: string; lastUsedAt: string | null }>;
};

export const NO_CONNECTION: ClaudeConnection = { everConnected: false, active: [] };

/** The latest use across the live connections, or null. */
export function lastUsedAt(connection: ClaudeConnection): string | null {
  let latest: string | null = null;
  for (const app of connection.active) {
    if (app.lastUsedAt && (!latest || app.lastUsedAt > latest)) latest = app.lastUsedAt;
  }
  return latest;
}

export type NudgeFacts = {
  /** The account finished the first-login wizard (the step was offered there). */
  onboardingCompletedAt: string | null;
  /** Days of the last 30 (in the account's zone) with the app open; the card waits for the second. */
  activeDays: number;
  connection: ClaudeConnection | null;
  shownAt: string | null;
  dismissedAt: string | null;
};

/**
 * Whether the dashboard shows the card. Only once: it appears on the first
 * day with the app open after the day of the wizard (two active days) and
 * stays for that one day; a close hides it for good, and so does any
 * connection, past or present. Nothing while the facts are still loading.
 */
export function nudgeDue(facts: NudgeFacts, now: Date, timeZone: string): boolean {
  if (!facts.onboardingCompletedAt || !facts.connection) return false;
  if (facts.connection.everConnected || facts.dismissedAt) return false;
  if (facts.activeDays < 2) return false;
  if (!facts.shownAt) return true;
  return dayKeyIn(new Date(facts.shownAt), timeZone) === dayKeyIn(now, timeZone);
}

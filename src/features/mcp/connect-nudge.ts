import { dayKeyIn } from "@/features/pwa/offer";

/**
 * "Connect Gradus with Claude" (36.9), the rules without React so they can
 * be tested: the step of the first-login wizard, the one-time card on the
 * dashboard and the status in Settings → Connected apps share them.
 */

/** Where Claude lists its connectors; the guide opens it in a new tab. */
export const CLAUDE_CONNECTORS_URL = "https://claude.ai/customize/connectors";

/** The three ways people use Claude: the guide has steps for each. */
export const CONNECT_PLATFORMS = ["web", "desktop", "mobile"] as const;
export type ConnectPlatform = (typeof CONNECT_PLATFORMS)[number];

/** Steps of the guide per platform; the texts live in `mcp.guide.platforms.<platform>.steps.<key>`. */
export const CONNECT_STEPS: Record<ConnectPlatform, readonly string[]> = {
  web: ["settings", "add", "paste", "connect", "enable"],
  desktop: ["settings", "add", "paste", "connect", "enable"],
  mobile: ["elsewhere", "appears", "enable"],
};

/** The three example prompts, in the order shown; texts in `mcp.guide.examples.<key>`. */
export const CONNECT_EXAMPLES = ["contacts", "tasks", "mindMap"] as const;

/** Which platform the guide opens on, from the device at hand. */
export function defaultPlatform(userAgent: string | null | undefined): ConnectPlatform {
  if (!userAgent) return "web";
  return /iPhone|iPad|iPod|Android/i.test(userAgent) ? "mobile" : "web";
}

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

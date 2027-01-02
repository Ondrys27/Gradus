import type { ClientGuide, ConnectPlatform } from "./clients/types";
import type { AiConnectReason } from "./request";

/**
 * The rules of the "Connect Gradus with your AI" window (38.2) without
 * React, so they can be tested: which screen it opens on, which live
 * connections can simply be let into a new company, how the window notices
 * that a connection appeared, and which device's guide to open.
 */

/** The screens of the window, in the order people usually pass them. */
export type ConnectScreen = "why" | "extend" | "pick" | "guide" | "done" | "none";

/** What the window needs to know about one live connection of the account. */
export type LiveGrant = {
  id: string;
  clientName: string;
  /** The companies the connection may act in. */
  spaceIds: readonly string[];
};

/**
 * The live connections that do not reach the company the window is about:
 * each can be let in with one click instead of a second setup (38.2, 3).
 */
export function extendOffers(grants: readonly LiveGrant[], spaceId: string | null): LiveGrant[] {
  if (!spaceId) return [];
  return grants.filter((grant) => !grant.spaceIds.includes(spaceId));
}

/**
 * Where the window starts. The first account opening starts with why; a
 * company or an invite offers the existing connections first when there are
 * any and otherwise persuades too; the dashboard card and Settings skip the
 * persuasion, the person came for the steps.
 */
export function startScreen(
  reason: AiConnectReason,
  grants: readonly LiveGrant[],
  spaceId: string | null,
): ConnectScreen {
  if (reason === "dashboard" || reason === "settings") return "pick";
  if ((reason === "company" || reason === "invite") && extendOffers(grants, spaceId).length > 0)
    return "extend";
  return "why";
}

/**
 * Whether a connection appeared since the window opened: a connection that
 * was not there before, or (when the window is about a company) one that now
 * reaches that company. Returns the connection, so the done screen can name
 * the client.
 */
export function connectionAppeared(
  before: readonly LiveGrant[],
  now: readonly LiveGrant[],
  spaceId: string | null,
): LiveGrant | null {
  const known = new Map(before.map((grant) => [grant.id, grant]));
  for (const grant of now) {
    const previous = known.get(grant.id);
    if (!previous) return grant;
    if (spaceId && !previous.spaceIds.includes(spaceId) && grant.spaceIds.includes(spaceId))
      return grant;
  }
  return null;
}

/** Which device the person seems to be on; phones and tablets get the mobile guide. */
export function deviceOf(userAgent: string | null | undefined): ConnectPlatform {
  if (!userAgent) return "web";
  return /iPhone|iPad|iPod|Android/i.test(userAgent) ? "mobile" : "web";
}

/** The tab the guide opens on: the device at hand when the service has a guide for it. */
export function defaultPlatform(client: ClientGuide, userAgent: string | null | undefined): ConnectPlatform {
  const device = deviceOf(userAgent);
  if (client.platforms[device]) return device;
  return client.platforms[client.fallbackPlatform] ? client.fallbackPlatform : platformsOf(client)[0];
}

/** The platforms the service has a guide for, in tab order. */
export function platformsOf(client: ClientGuide): ConnectPlatform[] {
  return (["web", "desktop", "mobile"] as const).filter((platform) => client.platforms[platform]);
}

/** The tile a live connection belongs to, by how the client named itself; null = not one of ours. */
export function clientOfName(clients: readonly ClientGuide[], clientName: string): ClientGuide | null {
  const name = clientName.trim().toLowerCase();
  return (
    clients.find((client) => client.clientNames.some((known) => name.startsWith(known))) ?? null
  );
}

/** The three prompts to try after connecting, by what the account may do; keys in `mcp.connect.try.*`. */
export const TRY_PROMPTS = ["meeting", "fire", "tasks"] as const;

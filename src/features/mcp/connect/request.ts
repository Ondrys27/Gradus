/**
 * "Connect Gradus with your AI" (38.2): when the window is asked for and by
 * whom. Without imports so the app's frame can read the marker on every
 * start while the window itself loads only when needed.
 *
 * The moments that open it are handed over through sessionStorage: the
 * first-login wizard marks it as it finishes (the celebration and the page
 * under it come first), a company just added marks it before the reload into
 * that company, an accepted invite before the switch into the company. An
 * account that never passes one of these moments never sees the window on
 * its own (existing accounts get the dashboard's card once, 36.9).
 */

/** sessionStorage: the request waiting for a calm screen. */
export const AI_CONNECT_KEY = "gradus.ai.connect";

/**
 * A window event: a request was just stored for this very page (the wizard
 * finished without a reload), so the frame takes it now instead of on the
 * next load. Requests stored before a reload (a company, an invite) do not
 * send it: the host would drop them as meant for another company.
 */
export const AI_CONNECT_STORED_EVENT = "gradus:ai-connect-stored";

/** Why the window opens; the analytics keep them apart. */
export const AI_CONNECT_REASONS = ["signup", "company", "invite", "dashboard", "settings"] as const;
export type AiConnectReason = (typeof AI_CONNECT_REASONS)[number];

export type AiConnectRequest = {
  reason: AiConnectReason;
  /** The company the window is about (a new one, the one just joined); null = the account. */
  spaceId: string | null;
};

export function storeConnectRequest(
  storage: Pick<Storage, "setItem"> | null,
  request: AiConnectRequest,
): void {
  if (!storage) return;
  try {
    storage.setItem(AI_CONNECT_KEY, JSON.stringify(request));
  } catch {
    // Private mode without storage: the window is skipped, the dashboard card remains.
  }
}

/**
 * Takes the waiting request, if there is one for this space, and clears it
 * either way (a request about another company is dropped, never carried over).
 */
export function takeConnectRequest(
  storage: Pick<Storage, "getItem" | "removeItem"> | null,
  activeSpaceId: string,
): AiConnectRequest | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(AI_CONNECT_KEY);
    if (raw === null) return null;
    storage.removeItem(AI_CONNECT_KEY);
    const parsed = parseConnectRequest(raw);
    if (!parsed) return null;
    if (parsed.spaceId && parsed.spaceId !== activeSpaceId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseConnectRequest(raw: string): AiConnectRequest | null {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object") return null;
    const reason = (value as { reason?: unknown }).reason;
    const spaceId = (value as { spaceId?: unknown }).spaceId;
    if (typeof reason !== "string" || !(AI_CONNECT_REASONS as readonly string[]).includes(reason))
      return null;
    if (spaceId !== null && spaceId !== undefined && typeof spaceId !== "string") return null;
    return { reason: reason as AiConnectReason, spaceId: spaceId ?? null };
  } catch {
    return null;
  }
}

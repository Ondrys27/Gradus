"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { previewBlocksRequest } from "@/features/account/preview";
import { readSpaceCookie, spaceHeaders } from "@/features/account/space-cookie";
import type { Database } from "@/types/database";
import { supabasePublicKey, supabaseUrl } from "./env";

let client: SupabaseClient<Database> | undefined;
let loadedSpaceCookie: string | null | undefined;

/** The active space cookie as it is now (another tab may have switched). */
export function currentSpaceCookie(): string | null {
  return typeof document === "undefined" ? null : readSpaceCookie(document.cookie);
}

/**
 * The active space cookie this tab was loaded with: the server picked the
 * space by it, and every request of this tab names the same one, so a switch
 * in another tab never mixes two companies here (the tab reloads instead).
 */
export function loadedSpace(): string | null {
  loadedSpaceCookie ??= currentSpaceCookie();
  return loadedSpaceCookie;
}

/**
 * fetch of the browser client: while the owner looks through a worker's eyes
 * ("View as", 32.1) every write is refused here, before it leaves the tab.
 */
const guardedFetch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  if (previewBlocksRequest(url, method)) {
    return Promise.resolve(
      new Response(JSON.stringify({ message: "preview_read_only", code: "preview_read_only" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }
  return fetch(input, init);
};

/** One browser client per tab; the session lives in cookies shared with the server. */
export function createClient(): SupabaseClient<Database> {
  client ??= createBrowserClient<Database>(supabaseUrl(), supabasePublicKey(), {
    global: { headers: spaceHeaders(loadedSpace()), fetch: guardedFetch },
  });
  return client;
}

let topics = 0;

/**
 * A Realtime topic of its own for each subscription. `channel()` hands back an
 * existing channel of the same name, so an effect that runs again (Strict Mode,
 * changed dependencies) would get the channel its cleanup is just removing and
 * hear nothing.
 */
export function realtimeTopic(name: string): string {
  topics += 1;
  return `${name}-${topics}`;
}

/**
 * Joins a Realtime channel with the signed-in session's token. Joined before
 * the session is read from the cookies, Realtime checks the subscription as
 * anon, refuses every table the policies keep from anon and stays silent.
 * `leave()` resolves once the channel is removed (a channel of the same name
 * made after that is a new one).
 */
export function joinSignedIn(
  supabase: SupabaseClient<Database>,
  channel: RealtimeChannel,
  onStatus?: Parameters<RealtimeChannel["subscribe"]>[0],
): { leave: () => Promise<void> } {
  let live = true;
  void supabase.realtime
    .setAuth()
    .catch(() => undefined)
    .then(() => {
      if (live) channel.subscribe(onStatus);
    });
  return {
    leave: async () => {
      live = false;
      await supabase.removeChannel(channel);
    },
  };
}

/** joinSignedIn for an effect: returns the cleanup. */
export function subscribeSignedIn(
  supabase: SupabaseClient<Database>,
  channel: RealtimeChannel,
  onStatus?: Parameters<RealtimeChannel["subscribe"]>[0],
): () => void {
  const { leave } = joinSignedIn(supabase, channel, onStatus);
  return () => {
    void leave();
  };
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useUserSettings } from "@/features/account/queries";
import { createClient, joinSignedIn } from "@/lib/supabase/client";
import {
  applyTyping,
  nextExpiry,
  parseTypingPayload,
  pruneTyping,
  shouldSendTyping,
  TYPING_EVENT,
  TYPING_TTL_MS,
  typingTopic,
  typistsIn,
  type TypingPayload,
  type TypingState,
} from "./typing";

/**
 * "Typing…" in Messages (32.3): while Messages are open, the tab listens on
 * the private channel of each conversation of the list (the open one and the
 * newest, typing.ts) and tells the open one when its person types. Nothing
 * is stored and nothing goes to analytics. Whoever hides their online status
 * sends nothing (the database refuses it too) but still sees the others.
 */

type TypingApi = {
  /** The members typing in a conversation now. */
  typists: (channelId: string | null) => string[];
  /** A key press in the composer of a conversation. */
  typing: (channelId: string) => void;
  /** Sent, cleared or left: the others drop the name at once. */
  stopped: (channelId: string) => void;
};

const NOOP: TypingApi = { typists: () => [], typing: () => undefined, stopped: () => undefined };
const TypingContext = createContext<TypingApi>(NOOP);

export function useTyping(): TypingApi {
  return useContext(TypingContext);
}

/** Channels of the same topic must be fully gone before a new one is made, or `channel()` returns the old one. */
const removing = new Map<string, Promise<unknown>>();

export function TypingProvider({
  me,
  channels,
  children,
}: {
  /** The member token of the signed-in person in this space. */
  me: string;
  /** The conversations to listen to (typingChannels()). */
  channels: readonly string[];
  children: ReactNode;
}) {
  const settings = useUserSettings();
  const sends = settings.show_online !== false;
  const [state, setState] = useState<TypingState>({});
  const [now, setNow] = useState(() => Date.now());
  const joined = useRef(new Map<string, RealtimeChannel>());
  const lastSent = useRef(new Map<string, number>());
  const meRef = useRef(me);
  meRef.current = me;
  const key = channels.join(",");

  useEffect(() => {
    if (!key || !me) return;
    const supabase = createClient();
    const live = joined.current;
    const leaves: Array<() => Promise<void>> = [];
    let stopped = false;
    for (const channelId of key.split(",")) {
      const topic = typingTopic(channelId);
      const before = removing.get(topic) ?? Promise.resolve();
      void before.then(() => {
        if (stopped) return;
        const channel = supabase.channel(topic, {
          config: { private: true, broadcast: { self: false, ack: false } },
        });
        channel.on("broadcast", { event: TYPING_EVENT }, ({ payload }) => {
          const parsed = parseTypingPayload(payload);
          if (!parsed) return;
          const at = Date.now();
          setNow(at);
          setState((current) => applyTyping(current, channelId, parsed, meRef.current, at));
        });
        const { leave } = joinSignedIn(supabase, channel, (status) => {
          if (stopped) return;
          if (status === "SUBSCRIBED") live.set(channelId, channel);
          else live.delete(channelId);
        });
        leaves.push(async () => {
          live.delete(channelId);
          const done = leave();
          removing.set(topic, done);
          await done;
          if (removing.get(topic) === done) removing.delete(topic);
        });
      });
    }
    return () => {
      stopped = true;
      for (const leave of leaves) void leave();
    };
  }, [key, me]);

  // Names disappear on their own when their four seconds run out.
  useEffect(() => {
    const at = Date.now();
    const next = nextExpiry(state, at);
    if (next === null) return;
    const timer = window.setTimeout(() => {
      const tick = Date.now();
      setNow(tick);
      setState((current) => pruneTyping(current, tick));
    }, Math.max(next - at, 50));
    return () => window.clearTimeout(timer);
  }, [state]);

  const send = useCallback((channelId: string, payload: TypingPayload) => {
    const channel = joined.current.get(channelId);
    if (!channel) return;
    void channel.send({ type: "broadcast", event: TYPING_EVENT, payload }).catch(() => undefined);
  }, []);

  const typing = useCallback(
    (channelId: string) => {
      if (!sends || !me) return;
      const at = Date.now();
      if (!shouldSendTyping(lastSent.current.get(channelId) ?? null, at)) return;
      lastSent.current.set(channelId, at);
      send(channelId, { member: me, typing: true });
    },
    [me, send, sends],
  );

  const stopped = useCallback(
    (channelId: string) => {
      const at = lastSent.current.get(channelId);
      if (at === undefined) return;
      lastSent.current.delete(channelId);
      // Only when the others may still show the name.
      if (sends && me && Date.now() - at < TYPING_TTL_MS) send(channelId, { member: me, typing: false });
    },
    [me, send, sends],
  );

  const api = useMemo<TypingApi>(
    () => ({ typists: (channelId) => typistsIn(state, channelId, now), typing, stopped }),
    [state, now, typing, stopped],
  );
  return <TypingContext.Provider value={api}>{children}</TypingContext.Provider>;
}

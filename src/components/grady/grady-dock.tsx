"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import dynamic from "next/dynamic";
import { GradyButton } from "@/components/layout/grady-button";
import { usePreview } from "@/features/account/preview";
import { useSession } from "@/features/account/queries";
import { useCloseOnErrorScreen } from "@/features/errors/error-screen-state";
import { useGradyOverlay } from "@/features/grady/overlay-store";
import { useGradySuggestions } from "@/features/grady/queries";
import { useGradyChat } from "@/features/grady/use-grady-chat";
import { track } from "@/lib/analytics/client";
import { whenIdle } from "@/lib/idle";
import { useUrlIntent } from "@/lib/use-url-intent";
import { AutoActionNotice } from "./auto-action-notice";
import { NotesIntro } from "./notes-intro";
import { UsernameNotice } from "./username-notice";
import { DaySummary } from "./day-summary";
import { ProactiveGrady } from "./proactive-grady";

const loadPanel = () => import("./grady-panel");

/** The chat panel is not part of the first load; it is fetched when idle. */
const GradyPanel = dynamic(() => loadPanel().then((module) => module.GradyPanel), {
  ssr: false,
});

/**
 * Grady in the bottom-right corner: the button and its panel. The chat lives
 * here, so an answer keeps streaming (and is saved) when the panel closes.
 * Unseen suggestions make the button's ring pulse; a task Grady marked done
 * is announced next to the button with Undo, never silently. Now and then
 * Grady also flies in on his own (bottom left) when he has something to say.
 * While the error page is on screen, none of it shows and the panel closes.
 * Neither during "View as" (32.1): Grady would answer and act as the owner,
 * with the owner's data, and a preview changes nothing.
 */
export function GradyDock() {
  const { user, worker } = useSession();
  const preview = usePreview(worker ? null : user.id);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // Not on the error page; the chat keeps its state for when the page is back.
  const errorShown = useCloseOnErrorScreen(close);
  const chat = useGradyChat();
  const suggestions = useGradySuggestions();
  const send = chat.send;
  const ask = useCallback(
    (prompt: string) => {
      setOpen(true);
      void send(prompt);
    },
    [send],
  );

  // A question asked elsewhere (the dashboard's Grady widget) goes out here, once.
  const askRequest = useGradyOverlay((value) => value.askRequest);
  const askedId = useRef(0);
  useEffect(() => {
    if (!askRequest || askRequest.id === askedId.current) return;
    askedId.current = askRequest.id;
    ask(askRequest.prompt);
  }, [askRequest, ask]);

  // Fetched once the browser is idle, so the first tap on Grady opens at once.
  useEffect(() => whenIdle(loadPanel), []);
  useEffect(() => {
    if (open) track("jarvis_opened", {});
  }, [open]);

  const list = suggestions.data ?? [];
  const unseen = list.filter((item) => !item.seen).length;
  const autoActions = list.filter((item) => item.type === "taskCompleted" && !item.seen);

  if (errorShown || preview) return null;

  return (
    <>
      <AnimatePresence>
        {!open && autoActions.length > 0 && (
          <AutoActionNotice
            key="notice"
            suggestions={autoActions}
            onOpenPanel={() => setOpen(true)}
          />
        )}
      </AnimatePresence>
      <GradyButton
        state={chat.pending ? "thinking" : "idle"}
        expanded={open}
        attention={unseen}
        onClick={() => setOpen((value) => !value)}
      />
      <Suspense>
        <OpenFromAddress onOpen={() => setOpen(true)} />
      </Suspense>
      <AnimatePresence>{open && <GradyPanel chat={chat} onClose={close} />}</AnimatePresence>
      <DaySummary panelOpen={open} />
      <ProactiveGrady panelOpen={open} onAsk={ask} />
      <UsernameNotice panelOpen={open} />
      <NotesIntro panelOpen={open} />
    </>
  );
}

/** `?grady=open` (the installed app's shortcut, 32.5) opens the panel once. */
function OpenFromAddress({ onOpen }: { onOpen: () => void }) {
  useUrlIntent("grady", (value) => {
    if (value === "open") onOpen();
  });
  return null;
}

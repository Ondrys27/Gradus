"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useCelebrationOpen } from "@/components/celebration/celebration-state";
import { useSession } from "@/features/account/queries";
import { useCan } from "@/features/account/workspace-queries";
import { gradyOverlay } from "@/features/grady/overlay-store";
import { useAfterContent } from "@/lib/after-content";
import { createClient } from "@/lib/supabase/client";
import { AI_CONNECT_STORED_EVENT, takeConnectRequest, type AiConnectRequest } from "./request";

/** The window loads only when asked for: it stays out of the app's first bundle (35.1). */
const AiConnectWindow = dynamic(
  () => import("./ai-connect-window").then((module) => module.AiConnectWindow),
  { ssr: false },
);

/** Asks for the window right away (the dashboard card, Settings, a company's introduction). */
const REQUEST_EVENT = "gradus:ai-connect";

export function requestAiConnect(request: AiConnectRequest) {
  window.dispatchEvent(new CustomEvent<AiConnectRequest>(REQUEST_EVENT, { detail: request }));
}

/** How often a waiting request looks for a calm screen, and for how long before it gives up. */
const CALM_CHECK_MS = 1500;
const CALM_TRIES = 80;

/**
 * Mounted once in the app's frame (38.2). Two ways in: a request waiting in
 * sessionStorage from the moment that earned it (the wizard finished, a
 * company was added, an invite accepted) opens once the page is on screen
 * and calm — nothing else open, no celebration, no tutorial, no field being
 * typed into — so it never lands over work in progress; a direct request
 * (a button) opens at once. A waiting request checks who it is for: a
 * company only for its owner, an invite only for a worker the owner let
 * connect (the right "integrations: MCP").
 */
export function AiConnectHost() {
  const { spaceId, worker } = useSession();
  const canMcp = useCan("integrations", "mcp");
  const contentReady = useAfterContent();
  const celebrating = useCelebrationOpen();
  const [pending, setPending] = useState<AiConnectRequest | null>(null);
  const [open, setOpen] = useState<AiConnectRequest | null>(null);

  useEffect(() => {
    if (!contentReady) return;
    const take = () => {
      const storage = typeof window === "undefined" ? null : window.sessionStorage;
      const request = takeConnectRequest(storage, spaceId);
      if (request) setPending(request);
    };
    take();
    // The wizard stores its request after the frame is up: without this it waited for a reload.
    window.addEventListener(AI_CONNECT_STORED_EVENT, take);
    return () => window.removeEventListener(AI_CONNECT_STORED_EVENT, take);
  }, [contentReady, spaceId]);

  useEffect(() => {
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<AiConnectRequest>).detail;
      if (detail) setOpen(detail);
    };
    window.addEventListener(REQUEST_EVENT, onRequest);
    return () => window.removeEventListener(REQUEST_EVENT, onRequest);
  }, []);

  // The tutorial's first choice waits while the window is due or on screen (tutorial-host.tsx).
  useEffect(() => {
    gradyOverlay.setAiConnectOpen(Boolean(pending || open));
    return () => gradyOverlay.setAiConnectOpen(false);
  }, [pending, open]);

  useEffect(() => {
    if (!pending || open) return;
    const allowed =
      pending.reason === "invite" ? Boolean(worker) && canMcp : !worker;
    if (!allowed) {
      setPending(null);
      return;
    }
    // The company must allow connected apps right now (its switch, the plan; the same check as
    // the consent screen), else the window would lead to a connection that cannot reach it.
    let spaceOpen: boolean | null = null;
    let cancelled = false;
    void Promise.resolve(
      createClient().rpc("mcp_space_open", { _space: pending.spaceId ?? spaceId }),
    ).then(
      ({ data }) => {
        if (cancelled) return;
        spaceOpen = data === true;
        if (!spaceOpen) setPending(null);
      },
      () => {
        if (!cancelled) setPending(null);
      },
    );
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      if (spaceOpen === null) return;
      if (calm()) {
        window.clearInterval(timer);
        setOpen(pending);
        setPending(null);
      } else if (tries >= CALM_TRIES) {
        window.clearInterval(timer);
        setPending(null);
      }
    }, CALM_CHECK_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // `celebrating` restarts the wait the moment a celebration closes.
  }, [pending, open, worker, canMcp, celebrating, spaceId]);

  if (!open) return null;
  return <AiConnectWindow request={open} onClose={() => setOpen(null)} />;
}

/** Nothing else on the screen and nobody typing. */
function calm(): boolean {
  if (document.visibilityState !== "visible") return false;
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return false;
  const overlay = gradyOverlay.get();
  if (overlay.tourActive || overlay.summaryOpen || overlay.noticeOpen) return false;
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)
  )
    return false;
  return true;
}

"use client";

import { useSyncExternalStore } from "react";
import { detectInstallPlatform, isPhoneDevice, type DetectedPlatform } from "./platform";
import { isStandalone } from "./display";

/**
 * The browser's own install button (32.5). Chrome, Edge and Samsung Internet
 * offer the page `beforeinstallprompt`; it is kept (and the browser's own
 * mini bar on Android held back, the app offers it itself after the third
 * day) so "Install" in the bar or the guide can press it. `appinstalled`
 * says it happened, from our button or from the browser's address bar; the
 * app shell measures it (pwa_installed), signed out nothing is measured.
 */

type InstallChoice = { outcome: "accepted" | "dismissed" };
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
};

/** Where an install started: our bar, the guide (Settings, the website) or the browser itself. */
export type InstallSource = "prompt" | "guide" | "browser" | "launch";

type State = {
  canInstall: boolean;
  /** Installed while this page was open. */
  installedNow: boolean;
  /** The last install to measure, with a counter so each is measured once. */
  installed: { id: number; via: InstallSource } | null;
};

let deferred: BeforeInstallPromptEvent | null = null;
let pendingSource: InstallSource | null = null;
let state: State = { canInstall: false, installedNow: false, installed: null };
const listeners = new Set<() => void>();
let capturing = false;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const SERVER_STATE: State = { canInstall: false, installedNow: false, installed: null };

/** Listens for the two events from the first moment the page runs; once per page. */
export function startInstallCapture() {
  if (capturing || typeof window === "undefined") return;
  capturing = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    set({ canInstall: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    const via = pendingSource ?? "browser";
    pendingSource = null;
    set({ canInstall: false, installedNow: true, installed: { id: (state.installed?.id ?? 0) + 1, via } });
  });
}

/** Presses the browser's install button; "unavailable" when the browser offers none. */
export async function promptInstall(from: "prompt" | "guide"): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferred;
  if (!event) return "unavailable";
  pendingSource = from;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    // The event works once; the browser fires a new one if it may ask again.
    deferred = null;
    set({ canInstall: false });
    if (choice.outcome !== "accepted") pendingSource = null;
    return choice.outcome;
  } catch {
    pendingSource = null;
    return "unavailable";
  }
}

/** The first launch as the installed app on a device that did not see the install (iOS). */
export function reportLaunchInstall() {
  set({ installed: { id: (state.installed?.id ?? 0) + 1, via: "launch" } });
}

export function useInstallPrompt(): State {
  return useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
}

const noSubscribe = () => () => {};

/** The guide for this device; null on the server and while hydrating. */
export function useInstallPlatform(): DetectedPlatform | null {
  return useSyncExternalStore(noSubscribe, clientPlatform, () => null);
}

let platformCache: DetectedPlatform | null = null;
function clientPlatform(): DetectedPlatform {
  platformCache ??= detectInstallPlatform({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  });
  return platformCache;
}

/** A phone by its user agent (a narrow computer window is no phone). False on the server. */
export function useIsPhoneDevice(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => isPhoneDevice({ userAgent: navigator.userAgent }),
    () => false,
  );
}

/** Running as the installed app. False on the server and while hydrating. */
export function useStandalone(): boolean {
  return useSyncExternalStore(noSubscribe, () => isStandalone(window), () => false);
}

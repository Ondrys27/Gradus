"use client";

/**
 * After a change in the app, the server sends the e-mails the change caused
 * (an assignment, a comment, a mention…) to the people who want them at once
 * (34.2). One quiet request a moment after the last change, only inside the
 * app; the server finds what waits by the signed-in account itself.
 *
 * A request still waiting when the page is left goes at once, with the
 * session it belongs to (a later one would be a 401 after sign-out).
 */

const DELAY_MS = 1500;
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function send(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  void fetch("/api/task-notify", { method: "POST", keepalive: true }).catch(() => undefined);
}

function flushOnLeave(): void {
  if (timer) send();
}

export function scheduleTaskEmails(): void {
  if (typeof window === "undefined") return;
  if (!window.location.pathname.startsWith("/app")) return;
  if (!listening) {
    listening = true;
    window.addEventListener("pagehide", flushOnLeave);
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(send, DELAY_MS);
}

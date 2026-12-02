"use client";

/**
 * After a change in the app, the server sends the e-mails the change caused
 * (an assignment, a comment, a mention…) to the people who want them at once
 * (34.2). One quiet request a moment after the last change, only inside the
 * app; the server finds what waits by the signed-in account itself.
 */

const DELAY_MS = 1500;
let timer: ReturnType<typeof setTimeout> | null = null;

export function scheduleTaskEmails(): void {
  if (typeof window === "undefined") return;
  if (!window.location.pathname.startsWith("/app")) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void fetch("/api/task-notify", { method: "POST", keepalive: true }).catch(() => undefined);
  }, DELAY_MS);
}

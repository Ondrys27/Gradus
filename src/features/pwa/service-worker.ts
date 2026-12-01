/**
 * The service worker of the installed app (32.5), served by /sw.js. It does
 * only two things: it makes Gradus installable, and when a page of the site
 * cannot be loaded because the device is offline it answers with the
 * offline page ("You're offline", Try again).
 *
 * It never keeps data or pages of the app: the one thing in its cache is
 * the offline page, every page and every request go to the network as
 * before (only page loads pass through it at all), so nobody ever sees
 * yesterday's numbers. A new deployment changes the version in the script;
 * the browser installs it on the next page load and it takes over at once
 * (skipWaiting + clients.claim), so nothing waits for every tab to close.
 */

export const SERVICE_WORKER_PATH = "/sw.js";
export const OFFLINE_PATH = "/offline";
/** Every cache of this worker starts with it; older versions' caches are removed. */
export const CACHE_PREFIX = "gradus-offline-";

export function serviceWorkerSource(version: string): string {
  const cache = JSON.stringify(`${CACHE_PREFIX}${version.replace(/[^a-zA-Z0-9._-]/g, "") || "dev"}`);
  const offline = JSON.stringify(OFFLINE_PATH);
  const prefix = JSON.stringify(CACHE_PREFIX);
  return `"use strict";
// Gradus: installable app and an offline page. Nothing else is cached.
const CACHE = ${cache};
const OFFLINE_URL = ${offline};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(${prefix}) && key !== CACHE).map((key) => caches.delete(key)),
      );
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Only loading a page of this site; data, scripts and files never pass through here.
  if (request.mode !== "navigate" || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(
    (async () => {
      try {
        const preloaded = await event.preloadResponse;
        if (preloaded) return preloaded;
        return await fetch(request);
      } catch (error) {
        const cache = await caches.open(CACHE);
        const page = await cache.match(OFFLINE_URL);
        if (page) return page;
        throw error;
      }
    })(),
  );
});
`;
}

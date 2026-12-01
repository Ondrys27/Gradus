import { serviceWorkerSource } from "@/features/pwa/service-worker";
import { APP_VERSION } from "@/lib/app-version";

// Built once per deployment: the version inside makes the browser take the new worker.
export const dynamic = "force-static";

/** The service worker of the installed app (32.5): installable, an offline page, no cache of data. */
export function GET() {
  return new Response(serviceWorkerSource(APP_VERSION), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "Service-Worker-Allowed": "/",
    },
  });
}

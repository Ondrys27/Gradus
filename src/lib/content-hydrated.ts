/**
 * Whether the page under the app frame has hydrated (35.1).
 *
 * Since every section has a skeleton (loading.tsx), a full page load streams
 * the frame first and the page after it, and React hydrates them apart: the
 * frame as soon as the code is in, the page once its HTML has arrived. Reads
 * the frame starts in between (the past-due banner reads the subscription
 * row, the top bar the level) can finish before the page hydrates; a page
 * that reads the same data would then hydrate with it against the server's
 * "still loading" HTML, and React throws the page away with a hydration
 * error. So until the page has hydrated, finished reads wait (the requests
 * themselves go out at once, see `holdUntilContent`).
 *
 * "Hydrated" = no skeleton in <main> any more and the last element in it
 * belongs to React (a part React has not hydrated yet is plain server HTML).
 * A page without <main> (the web, the administration) waits for nothing. If
 * that is still not true a few seconds after the whole document has loaded,
 * the reads go through anyway: a late hydration error is better than data
 * that never shows.
 */

/** The longest reads wait after the whole document has loaded. */
export const CONTENT_HYDRATION_GRACE_MS = 3000;
const POLL_MS = 40;

let ready = typeof window === "undefined";
let waiting: Promise<void> | null = null;

/** Whether `element` has been hydrated or created by React. */
function ownedByReact(element: Element): boolean {
  for (const key in element) if (key.startsWith("__reactFiber$")) return true;
  return false;
}

/** Whether the page in `root` (the app's <main>, or null) is hydrated. */
export function routeContentHydrated(root: Element | null): boolean {
  if (!root) return true;
  if (root.querySelector("[data-route-loading]")) return false;
  const elements = root.getElementsByTagName("*");
  const last = elements[elements.length - 1];
  return !last || ownedByReact(last);
}

export function isContentHydrated(): boolean {
  return ready;
}

/** Resolves once the first page is hydrated (at once afterwards, and on the server). */
export function whenContentHydrated(): Promise<void> {
  if (ready) return Promise.resolve();
  waiting ??= new Promise<void>((resolve) => {
    let loadedAt: number | null = null;
    const done = () => {
      window.clearInterval(timer);
      window.removeEventListener("load", onLoad);
      ready = true;
      resolve();
    };
    const onLoad = () => {
      loadedAt ??= Date.now();
    };
    const check = () => {
      if (loadedAt === null && document.readyState === "complete") loadedAt = Date.now();
      if (routeContentHydrated(document.querySelector("main"))) return done();
      if (loadedAt !== null && Date.now() - loadedAt >= CONTENT_HYDRATION_GRACE_MS) done();
    };
    window.addEventListener("load", onLoad);
    const timer = window.setInterval(check, POLL_MS);
    check();
  });
  return waiting;
}

/**
 * The query client's default `persister` (providers.tsx): runs the read at
 * once and hands its result (or error) over only once the first page has
 * hydrated. After that it is the read itself.
 */
export async function holdUntilContent<T, C>(queryFn: (context: C) => T | Promise<T>, context: C): Promise<T> {
  if (ready) return queryFn(context);
  try {
    return await queryFn(context);
  } finally {
    await whenContentHydrated();
  }
}

/** For tests: start over as a freshly loaded page. */
export function resetContentHydrated(value = false) {
  ready = value;
  waiting = null;
}

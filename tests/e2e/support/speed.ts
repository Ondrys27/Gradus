import type { BrowserContext, CDPSession, Locator, Page } from "@playwright/test";
import { asUser, type Account } from "./accounts";

/**
 * Speed measurements (35.1), shared by `scripts/speed-measure.ts` (the tables
 * in docs/rychlost) and the budget test `tests/e2e/91-speed.spec.ts`.
 *
 * Everything is timed inside the page, from the click's own event time
 * (`event.timeStamp`, the moment the browser saw the click) on frames
 * (`requestAnimationFrame`), so the numbers do not include Playwright's
 * round trips:
 *  - first change: the new section is committed (the address is the new one,
 *    its skeleton or its content is drawn),
 *  - content: the target is on screen and no skeleton is left in it.
 */

export type Probe = {
  /** CSS of the element that has to be there (default `main h1`). */
  ready?: string;
  /** Where no skeleton may be left (default `main`). */
  scope?: string;
  /** The address the click leads to (path only); null = the address does not change. */
  path?: string | null;
  /** Text the ready element has to contain (a detail of one record among others). */
  text?: string | null;
};

export type Timing = { firstChange: number; content: number };

declare global {
  interface Window {
    __speed?: {
      armed: boolean;
      t0: number | null;
      firstChange: number | null;
      content: number | null;
      probe: Required<Probe>;
    };
  }
}

/** Installed before any page script: watches for the click and the frames after it. */
function probeScript() {
  const state: NonNullable<Window["__speed"]> = {
    armed: false,
    t0: null,
    firstChange: null,
    content: null,
    probe: { ready: "main h1", scope: "main", path: null, text: null },
  };
  window.__speed = state;
  /** A placeholder the person can see (one below the fold waits there on purpose). */
  const skeletonOnScreen = (scope: Element) =>
    [...scope.querySelectorAll('[data-slot="skeleton"], [data-route-loading]')].some((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight;
    });
  (window as unknown as { __skeletonOnScreen: typeof skeletonOnScreen }).__skeletonOnScreen = skeletonOnScreen;
  const clean = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);
  const committed = () => state.probe.path === null || clean(location.pathname) === state.probe.path;
  const settled = () => {
    if (!committed()) return false;
    const target = [...document.querySelectorAll(state.probe.ready)].find(
      (element) => state.probe.text === null || (element.textContent ?? "").includes(state.probe.text),
    );
    if (!target) return false;
    const scope = document.querySelector(state.probe.scope);
    if (!scope) return false;
    if (scope.closest("[data-navigating]") || scope.matches("[data-navigating]")) return false;
    return !skeletonOnScreen(scope);
  };
  const tick = () => {
    const now = performance.now();
    if (state.firstChange === null && state.probe.path !== null && committed()) state.firstChange = now;
    if (state.content === null && settled()) {
      state.content = now;
      if (state.firstChange === null) state.firstChange = now;
      return;
    }
    requestAnimationFrame(tick);
  };
  document.addEventListener(
    "click",
    (event) => {
      if (!state.armed || state.t0 !== null) return;
      state.armed = false;
      state.t0 = event.timeStamp;
      requestAnimationFrame(tick);
    },
    true,
  );
}

export async function installSpeedProbe(context: BrowserContext) {
  await context.addInitScript(probeScript);
}

/** Clicks `target` and returns how long the section took to start and to show its content. */
export async function measureClick(
  page: Page,
  target: Locator,
  probe: Probe,
  options: { hoverMs?: number; timeoutMs?: number } = {},
): Promise<Timing> {
  await page.evaluate((next) => {
    const state = window.__speed!;
    state.armed = true;
    state.t0 = null;
    state.firstChange = null;
    state.content = null;
    state.probe = {
      ready: next.ready ?? "main h1",
      scope: next.scope ?? "main",
      path: next.path ?? null,
      text: next.text ?? null,
    };
  }, probe);
  // A person points at the item before clicking it: the menu fetches the page then.
  if (options.hoverMs) {
    await target.hover();
    await page.waitForTimeout(options.hoverMs);
  }
  await target.click();
  const handle = await page
    .waitForFunction(
      () => {
        const state = window.__speed!;
        return state.t0 !== null && state.content !== null
          ? { firstChange: state.firstChange! - state.t0, content: state.content - state.t0 }
          : null;
      },
      undefined,
      { timeout: options.timeoutMs ?? 30_000, polling: 50 },
    )
    .catch(async (error: Error) => {
      // Say what was missing, not only that the wait ran out.
      const why = await page.evaluate(() => {
        const state = window.__speed!;
        const scope = document.querySelector(state.probe.scope);
        return {
          clicked: state.t0 !== null,
          path: location.pathname + location.search,
          probe: state.probe,
          ready: document.querySelectorAll(state.probe.ready).length,
          skeletons: scope
            ? [...scope.querySelectorAll('[data-slot="skeleton"], [data-route-loading]')]
                .filter((element) => {
                  const box = element.getBoundingClientRect();
                  return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight;
                })
                .map((element) => element.parentElement?.outerHTML.slice(0, 300))
            : "no scope",
        };
      });
      throw new Error(`${error.message}\n${JSON.stringify(why, null, 2)}`);
    });
  const timing = (await handle.jsonValue()) as Timing;
  return { firstChange: Math.round(timing.firstChange), content: Math.round(timing.content) };
}

/**
 * Opening the app: from the start of the navigation (`performance.timeOrigin`)
 * to the first frame with the page's content and no skeleton in it.
 */
export async function measureOpen(page: Page, url: string, probe: Probe = {}): Promise<number> {
  await page.goto(url, { waitUntil: "commit" });
  const handle = await page.waitForFunction(
    (next) => {
      const ready = next.ready ?? "main h1";
      const scope = document.querySelector(next.scope ?? "main");
      if (!document.querySelector(ready) || !scope) return null;
      const onScreen = (window as unknown as { __skeletonOnScreen: (scope: Element) => boolean }).__skeletonOnScreen;
      if (onScreen(scope)) return null;
      return performance.now();
    },
    probe,
    { timeout: 60_000, polling: "raf" },
  );
  return Math.round((await handle.jsonValue()) as number);
}

/** Chrome DevTools' "Fast 4G": 9 Mbit/s down, 1.5 Mbit/s up, 60 ms added to every round trip. */
export const FAST_4G = {
  offline: false,
  latency: 60,
  downloadThroughput: (9 * 1024 * 1024) / 8,
  uploadThroughput: (1.5 * 1024 * 1024) / 8,
};

export async function throttle(page: Page, conditions: typeof FAST_4G | null): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send(
    "Network.emulateNetworkConditions",
    conditions ?? { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
  );
  return cdp;
}

/** The sections of the menu, in its order, with what proves each one has its content. */
export const SPEED_SECTIONS: readonly { key: string; path: string; probe?: Probe }[] = [
  { key: "dashboard", path: "/app", probe: { ready: '[data-testid="widget-board"] [data-testid="widget"]' } },
  { key: "tasks", path: "/app/ukoly-crm" },
  // The calendar draws its grid at once and the events into it: content = an event.
  { key: "calendar", path: "/app/kalendar", probe: { ready: '[data-tutorial="calendar-item"]' } },
  { key: "contacts", path: "/app/kontakty" },
  { key: "coldCalling", path: "/app/cold-calling" },
  { key: "pipeline", path: "/app/pipeline", probe: { ready: '[data-tutorial="deal-card"]' } },
  { key: "scheduler", path: "/app/planovac" },
  { key: "milestones", path: "/app/milniky" },
  { key: "notes", path: "/app/poznamky" },
  { key: "finance", path: "/app/finance" },
  { key: "workers", path: "/app/firma" },
  { key: "messages", path: "/app/zpravy" },
];

/** The menu item of a section in the sidebar (a desktop window). */
export function menuItem(page: Page, path: string): Locator {
  return page.locator(`aside nav a[href="${path}"]`).first();
}

/** The middle of a list of timings (they jitter; one slow frame should not decide). */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

/** Two notes with a body (the list shows them, the editor opens them): their titles and a line of text. */
export const SPEED_NOTES = [
  { title: "Konkurence v Brně", text: "Tři pekárny v okolí" },
  { title: "Ceník služeb", text: "Web od 30 000 Kč" },
] as const;

export async function seedSpeedNotes(account: Account) {
  await asUser(account, async (client) => {
    const { error } = await client.from("notes").insert(
      SPEED_NOTES.map((note) => ({
        user_id: account.id,
        space_id: account.id,
        title: note.title,
        content_text: `${note.title}\n${note.text}`,
        content: {
          type: "doc",
          content: [
            { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: note.title }] },
            { type: "paragraph", content: [{ type: "text", text: note.text }] },
          ],
        },
      })),
    );
    if (error) throw error;
  });
}

/** The note of the list that is not open now (a computer opens the first one), and its line of text. */
export async function otherNote(page: Page) {
  const closed = page.locator('[data-tutorial="note-item"]:not([aria-current="true"])');
  for (const note of SPEED_NOTES) {
    const item = closed.filter({ hasText: note.title }).first();
    if ((await item.count()) > 0) return { item, text: note.text };
  }
  throw new Error("no closed speed note in the list");
}

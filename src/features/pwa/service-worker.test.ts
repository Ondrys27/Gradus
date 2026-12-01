import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { CACHE_PREFIX, OFFLINE_PATH, serviceWorkerSource } from "./service-worker";

const ORIGIN = "https://gradus.example";

type Handler = (event: Record<string, unknown>) => void;
type FakeResponse = { body: string };

/** Runs the worker's script in a sandbox with fake caches and network, like a browser would. */
function loadWorker(version = "abc1234", network: (url: string) => Promise<FakeResponse> = async (url) => ({ body: `page ${url}` })) {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, FakeResponse>>();
  const fetchCalls: string[] = [];
  const fetch = vi.fn(async (request: { url: string }) => {
    fetchCalls.push(request.url);
    return network(request.url);
  });
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        add: async (request: { url: string }) => {
          store.set(request.url, await fetch(request));
        },
        put: async (request: { url: string }, response: FakeResponse) => {
          store.set(request.url, response);
        },
        match: async (url: string) => store.get(new URL(url, ORIGIN).href),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  class Request {
    url: string;
    cache?: string;
    constructor(url: string, init?: { cache?: string }) {
      this.url = new URL(url, ORIGIN).href;
      this.cache = init?.cache;
    }
  }
  const self = {
    addEventListener: (type: string, handler: Handler) => {
      handlers[type] = handler;
    },
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
    registration: { navigationPreload: { enable: vi.fn(async () => {}) } },
  };
  vm.runInNewContext(serviceWorkerSource(version), { self, caches, fetch, Request, URL, Promise });

  const lifecycle = async (type: "install" | "activate") => {
    let wait: Promise<unknown> = Promise.resolve();
    handlers[type]!({ waitUntil: (promise: Promise<unknown>) => (wait = promise) });
    await wait;
  };
  const load = async (request: { url: string; mode?: string; method?: string }, preload?: Promise<FakeResponse | undefined>) => {
    let answer: Promise<FakeResponse> | null = null;
    handlers.fetch!({
      request: { mode: "navigate", method: "GET", ...request, url: new URL(request.url, ORIGIN).href },
      preloadResponse: preload ?? Promise.resolve(undefined),
      respondWith: (promise: Promise<FakeResponse>) => (answer = promise),
    });
    return answer as Promise<FakeResponse> | null;
  };
  return { self, stores, fetchCalls, lifecycle, load };
}

const entries = (stores: Map<string, Map<string, FakeResponse>>) =>
  [...stores.entries()].map(([name, store]) => [name, [...store.keys()]]);

describe("the service worker", () => {
  it("keeps nothing but the offline page and takes over at once", async () => {
    const worker = loadWorker();
    await worker.lifecycle("install");
    expect(entries(worker.stores)).toEqual([[`${CACHE_PREFIX}abc1234`, [`${ORIGIN}${OFFLINE_PATH}`]]]);
    expect(worker.self.skipWaiting).toHaveBeenCalled();
    await worker.lifecycle("activate");
    expect(worker.self.clients.claim).toHaveBeenCalled();
    expect(worker.self.registration.navigationPreload.enable).toHaveBeenCalled();
  });

  it("removes the caches of older versions and nobody else's", async () => {
    const worker = loadWorker("new");
    worker.stores.set(`${CACHE_PREFIX}old`, new Map([[`${ORIGIN}/offline`, { body: "old" }]]));
    worker.stores.set("someone-else", new Map());
    await worker.lifecycle("install");
    await worker.lifecycle("activate");
    expect([...worker.stores.keys()].sort()).toEqual([`${CACHE_PREFIX}new`, "someone-else"]);
  });

  it("leaves data, files and other sites alone", async () => {
    const worker = loadWorker();
    expect(await worker.load({ url: "/_next/static/chunk.js", mode: "no-cors" })).toBeNull();
    expect(await worker.load({ url: "/app?_rsc=1", mode: "cors" })).toBeNull();
    expect(await worker.load({ url: "/app", method: "POST" })).toBeNull();
    expect(await worker.load({ url: "/api/account/export" })).toBeNull();
    expect(await worker.load({ url: "https://stripe.com/pay" })).toBeNull();
  });

  it("loads every page from the network and never stores it", async () => {
    const worker = loadWorker();
    await worker.lifecycle("install");
    const page = await worker.load({ url: "/app/pipeline" });
    expect(page).toEqual({ body: `page ${ORIGIN}/app/pipeline` });
    const preloaded = await worker.load({ url: "/app" }, Promise.resolve({ body: "preloaded" }));
    expect(preloaded).toEqual({ body: "preloaded" });
    expect(entries(worker.stores)).toEqual([[`${CACHE_PREFIX}abc1234`, [`${ORIGIN}${OFFLINE_PATH}`]]]);
  });

  it("answers with the offline page when the network is gone", async () => {
    let online = true;
    const worker = loadWorker("v1", async (url) => {
      if (!online) throw new TypeError("Failed to fetch");
      return { body: url.endsWith(OFFLINE_PATH) ? "offline page" : "page" };
    });
    await worker.lifecycle("install");
    online = false;
    const page = await worker.load({ url: "/app/kalendar" }, Promise.reject(new TypeError("Failed to fetch")));
    expect(page).toEqual({ body: "offline page" });
  });

  it("puts only a clean version into the cache name", () => {
    expect(serviceWorkerSource('x";alert(1)//')).toContain(`"${CACHE_PREFIX}xalert1"`);
  });
});

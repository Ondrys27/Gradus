import "server-only";
import {
  bareHost,
  contactPageLinks,
  extractEmailCandidates,
  mergeCandidates,
  pickEmails,
  type EmailCandidate,
  type EmailConfidence,
} from "../extract";
import { ALLOW_ALL, DISALLOW_ALL, parseRobots, robotsAllows, type RobotsRules } from "../robots";
import {
  fetchPage,
  normalizeWebsite,
  type FenceOptions,
  type FetchFailure,
  type FetchOptions,
  type FetchedPage,
} from "./fetch-page";

/**
 * One website, politely (31.3): robots.txt first (per origin, also after a
 * redirect to another one), one request a second per host (or the site's
 * Crawl-delay up to 5 s), the home page and at most two more pages that
 * speak of contact or the company. No AI, no paid service.
 */

/** The gap between two requests to one host. */
export const HOST_GAP_MS = 1_000;
/** Pages besides the home page. */
export const EXTRA_PAGES = 2;

export type SiteLookup =
  | {
      status: "found";
      primary: string;
      extras: string[];
      confidence: EmailConfidence;
      sourceUrl: string;
      pages: number;
    }
  | { status: "none"; reason: "no_email"; pages: number }
  | { status: "failed"; reason: LookupFailure; pages: number };

export type LookupFailure =
  "invalid" | "blocked" | "robots" | "timeout" | "http" | "not_html" | "network" | "redirects";

const FAILURE: Record<FetchFailure, LookupFailure> = {
  invalid: "invalid",
  blocked: "blocked",
  robots: "robots",
  timeout: "timeout",
  http: "http",
  notHtml: "not_html",
  network: "network",
  redirects: "redirects",
};

export type SiteDeps = FenceOptions & {
  fetch?: (url: string, options: FetchOptions) => Promise<FetchedPage>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Give up starting new requests after this instant (epoch ms). */
  deadline?: number;
};

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function findEmailsOnSite(website: string, deps: SiteDeps = {}): Promise<SiteLookup> {
  const fetcher = deps.fetch ?? fetchPage;
  const sleep = deps.sleep ?? realSleep;
  const now = deps.now ?? Date.now;
  const fence: FenceOptions = { allowLoopback: deps.allowLoopback };

  const start = normalizeWebsite(website, fence);
  if (!start.ok) return { status: "failed", reason: start.reason, pages: 0 };

  const lastRequest = new Map<string, number>();
  const robotsByOrigin = new Map<string, RobotsRules>();
  let gapMs = HOST_GAP_MS;

  /** Waits for the host's turn and notes the request. */
  async function politely(url: URL) {
    const host = bareHost(url.hostname);
    const last = lastRequest.get(host);
    if (last !== undefined) {
      const wait = last + gapMs - now();
      if (wait > 0) await sleep(wait);
    }
    lastRequest.set(host, now());
  }

  async function robotsFor(url: URL): Promise<RobotsRules> {
    const known = robotsByOrigin.get(url.origin);
    if (known) return known;
    // Set first, so the robots request itself is not asked about robots.
    robotsByOrigin.set(url.origin, ALLOW_ALL);
    await politely(url);
    const answer = await fetcher(new URL("/robots.txt", url).toString(), {
      ...fence,
      kind: "robots",
      gate: async (next) => {
        // A redirect of robots.txt elsewhere is followed, still politely.
        if (next.origin !== url.origin) await politely(next);
        return "ok";
      },
    });
    let rules: RobotsRules;
    if (answer.ok) rules = parseRobots(answer.text);
    else if (answer.code === "http" && answer.status && answer.status >= 400 && answer.status < 500)
      rules = ALLOW_ALL;
    // Unreachable, a server error, blocked: nothing may be fetched.
    else rules = DISALLOW_ALL;
    robotsByOrigin.set(url.origin, rules);
    if (rules.crawlDelayMs) gapMs = Math.max(gapMs, rules.crawlDelayMs);
    return rules;
  }

  async function get(url: string): Promise<FetchedPage> {
    return fetcher(url, {
      ...fence,
      kind: "page",
      gate: async (next) => {
        const late = () => deps.deadline !== undefined && now() > deps.deadline;
        if (late()) return "stop";
        const rules = await robotsFor(next);
        if (!robotsAllows(rules, `${next.pathname}${next.search}`)) return "robots";
        await politely(next);
        return late() ? "stop" : "ok";
      },
    });
  }

  let pages = 0;
  const home = await get(start.url.toString());
  if (!home.ok) return { status: "failed", reason: FAILURE[home.code], pages };
  pages += 1;

  const hosts = [start.url.hostname, new URL(home.url).hostname];
  const found: EmailCandidate[][] = [
    extractEmailCandidates(home.text, { url: home.url, kind: "home" }),
  ];
  const early = pickEmails(found[0]!, hosts);
  // A general box of the company's own domain on the home page is enough.
  if (!early || early.confidence !== "high") {
    for (const link of contactPageLinks(home.text, home.url, EXTRA_PAGES)) {
      if (deps.deadline !== undefined && now() > deps.deadline) break;
      const page = await get(link);
      if (!page.ok) continue;
      pages += 1;
      found.push(extractEmailCandidates(page.text, { url: page.url, kind: "contact" }));
    }
  }

  const picked = pickEmails(mergeCandidates(found), hosts);
  if (!picked) return { status: "none", reason: "no_email", pages };
  return { status: "found", ...picked, pages };
}

import "server-only";
import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import zlib from "node:zlib";
import { isPublicAddress } from "@/features/scheduler/server/ics-fetch";

/**
 * Downloading a page of a company's website for the e-mail lookup (31.3),
 * fenced in: http(s) only, default ports, no credentials, public addresses
 * only, checked where the connection is made (the resolver answers only with
 * public addresses, so a DNS name that changes between check and connect
 * still can not reach an internal one) and again on every redirect, at most
 * three redirects, five seconds (redirects included) and 500 kB per page (a longer page is cut,
 * a compressed one is counted unpacked). Our own User-Agent. The tests and
 * the e2e site may allow loopback; production never does.
 */

export const PAGE_TIMEOUT_MS = 5_000;
export const PAGE_MAX_BYTES = 500 * 1024;
export const MAX_REDIRECTS = 3;
const MAX_URL_LENGTH = 2000;

export function userAgent(): string {
  const site = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://gradus.app").replace(
    /\/+$/,
    "",
  );
  return `Mozilla/5.0 (compatible; GradusBot/1.0; +${site}/soukromi)`;
}

export type FenceOptions = {
  /** Loopback (127.0.0.0/8, ::1) on any port: only tests and the e2e site. */
  allowLoopback?: boolean;
};

export type NormalizedWebsite =
  { ok: true; url: URL } | { ok: false; reason: "invalid" | "blocked" };

function isLoopback(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, "");
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(bare) || bare === "::1";
}

function addressAllowed(ip: string, options: FenceOptions): boolean {
  return isPublicAddress(ip) || (options.allowLoopback === true && isLoopback(ip));
}

/**
 * A website as the lookup fetches it, or why not: a missing scheme is
 * https, only http and https, no credentials, only the default port, no
 * local names and no private IP literals.
 */
export function normalizeWebsite(input: string, options: FenceOptions = {}): NormalizedWebsite {
  const trimmed = (input ?? "").trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return { ok: false, reason: "invalid" };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    return { ok: false, reason: "invalid" };
  if (url.username || url.password) return { ok: false, reason: "invalid" };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return { ok: false, reason: "invalid" };
  const bare = host.replace(/^\[|\]$/g, "");
  const loopbackAllowed = options.allowLoopback === true && isIP(bare) !== 0 && isLoopback(bare);
  if (url.port && !loopbackAllowed) {
    const standard = url.protocol === "https:" ? "443" : "80";
    if (url.port !== standard) return { ok: false, reason: "blocked" };
  }
  if (isIP(bare)) {
    if (!addressAllowed(bare, options)) return { ok: false, reason: "blocked" };
  } else if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home.arpa") ||
    host.endsWith(".intranet") ||
    host.endsWith(".corp") ||
    !host.includes(".")
  ) {
    return { ok: false, reason: "blocked" };
  }
  url.hash = "";
  return { ok: true, url };
}

export type Resolve = (host: string) => Promise<string[]>;

const defaultResolve: Resolve = async (host) =>
  (await dnsLookup(host, { all: true, verbatim: true })).map((entry) => entry.address);

class BlockedAddress extends Error {
  readonly code = "EGRADUSBLOCKED";
}

/**
 * The resolver of the connection: every address of the name must be public
 * (else the connection fails), and only those are handed to the socket.
 */
export function guardedLookup(resolve: Resolve, options: FenceOptions = {}): LookupFunction {
  return ((hostname: string, lookupOptions: unknown, callback: unknown) => {
    const done = (typeof lookupOptions === "function" ? lookupOptions : callback) as (
      error: NodeJS.ErrnoException | null,
      address?: string | { address: string; family: number }[],
      family?: number,
    ) => void;
    const all =
      typeof lookupOptions === "object" &&
      lookupOptions !== null &&
      (lookupOptions as { all?: boolean }).all === true;
    resolve(hostname).then(
      (addresses) => {
        if (!addresses.length || addresses.some((address) => !addressAllowed(address, options))) {
          done(new BlockedAddress("blocked"));
          return;
        }
        const entries = addresses.map((address) => ({ address, family: isIP(address) }));
        if (all) done(null, entries);
        else done(null, entries[0]!.address, entries[0]!.family);
      },
      (error: NodeJS.ErrnoException) => done(error),
    );
  }) as LookupFunction;
}

export type FetchFailure =
  "invalid" | "blocked" | "robots" | "timeout" | "http" | "notHtml" | "network" | "redirects";

export type FetchedPage =
  | { ok: true; url: string; status: number; text: string; truncated: boolean }
  | { ok: false; code: FetchFailure; status?: number };

type RawResponse = {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  truncated: boolean;
};

function decoderFor(stream: http.IncomingMessage): NodeJS.ReadableStream {
  const encoding = String(stream.headers["content-encoding"] ?? "")
    .toLowerCase()
    .trim();
  if (encoding === "gzip" || encoding === "x-gzip") return stream.pipe(zlib.createGunzip());
  if (encoding === "deflate") return stream.pipe(zlib.createInflate());
  if (encoding === "br") return stream.pipe(zlib.createBrotliDecompress());
  return stream;
}

/** One request without following redirects; the body up to maxBytes (cut, not refused). */
function requestOnce(
  url: URL,
  options: FenceOptions & { resolve: Resolve; deadline: number; maxBytes: number; accept: string },
): Promise<RawResponse> {
  return new Promise((resolvePromise, reject) => {
    const timeLeft = options.deadline - Date.now();
    if (timeLeft <= 0) {
      reject(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }));
      return;
    }
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request(
      url,
      {
        method: "GET",
        lookup: guardedLookup(options.resolve, options),
        headers: {
          "user-agent": userAgent(),
          accept: options.accept,
          "accept-language": "cs,en;q=0.8,*;q=0.5",
          "accept-encoding": "gzip, deflate, br",
        },
        agent: false,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          response.resume();
          resolvePromise({
            status,
            headers: response.headers,
            body: Buffer.alloc(0),
            truncated: false,
          });
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        let finished = false;
        const finish = (truncated: boolean) => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          resolvePromise({
            status,
            headers: response.headers,
            body: Buffer.concat(chunks).subarray(0, options.maxBytes),
            truncated,
          });
        };
        const body = decoderFor(response);
        body.on("data", (chunk: Buffer) => {
          if (finished) return;
          chunks.push(chunk);
          total += chunk.length;
          if (total >= options.maxBytes) {
            finish(true);
            request.destroy();
          }
        });
        body.on("end", () => finish(false));
        body.on("error", (error) => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          reject(error);
        });
      },
    );
    const timer = setTimeout(() => {
      request.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }));
    }, timeLeft);
    request.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    request.end();
  });
}

function charsetOf(contentType: string, head: Buffer): string {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const sniff = head.subarray(0, 2048).toString("latin1");
  const fromMeta = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(sniff)?.[1];
  return (fromMeta ?? "utf-8").toLowerCase();
}

function decodeBody(body: Buffer, contentType: string): string {
  const charset = charsetOf(contentType, body);
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

export type FetchOptions = FenceOptions & {
  /**
   * Called before every request (the first and each redirect): robots and
   * politeness; "stop" when the job's time is up.
   */
  gate: (url: URL) => Promise<"ok" | "robots" | "stop">;
  /** What is wanted: an HTML page or robots.txt (any text). */
  kind: "page" | "robots";
  resolve?: Resolve;
  timeoutMs?: number;
  maxBytes?: number;
};

function failureOf(error: unknown): FetchFailure {
  if (error instanceof BlockedAddress) return "blocked";
  const code = (error as { code?: string } | null)?.code;
  if (code === "EGRADUSBLOCKED") return "blocked";
  if (code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT") return "timeout";
  return "network";
}

/** Downloads a page within the fences above. Never throws. */
export async function fetchPage(input: string, options: FetchOptions): Promise<FetchedPage> {
  const resolve = options.resolve ?? defaultResolve;
  const maxBytes = options.maxBytes ?? PAGE_MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? PAGE_TIMEOUT_MS;
  // Five seconds for the page, redirects included.
  const deadline = Date.now() + timeoutMs;
  let current = input;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const normalized = normalizeWebsite(current, options);
    if (!normalized.ok) return { ok: false, code: normalized.reason };
    const url = normalized.url;
    const verdict = await options.gate(url);
    if (verdict !== "ok") return { ok: false, code: verdict === "robots" ? "robots" : "timeout" };
    let response: RawResponse;
    try {
      response = await requestOnce(url, {
        ...options,
        resolve,
        deadline,
        maxBytes,
        accept:
          options.kind === "page"
            ? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1"
            : "text/plain,*/*;q=0.1",
      });
    } catch (error) {
      return { ok: false, code: failureOf(error) };
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location) return { ok: false, code: "http", status: response.status };
      try {
        current = new URL(location, url).toString();
      } catch {
        return { ok: false, code: "invalid" };
      }
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      return { ok: false, code: "http", status: response.status };
    }
    const contentType = String(response.headers["content-type"] ?? "");
    if (options.kind === "page" && contentType && !/html|xml/i.test(contentType)) {
      return { ok: false, code: "notHtml", status: response.status };
    }
    return {
      ok: true,
      url: url.toString(),
      status: response.status,
      text: decodeBody(response.body, contentType),
      truncated: response.truncated,
    };
  }
  return { ok: false, code: "redirects" };
}

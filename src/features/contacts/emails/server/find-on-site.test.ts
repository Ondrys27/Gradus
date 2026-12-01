// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { FetchOptions, FetchedPage } from "./fetch-page";

vi.mock("server-only", () => ({}));
const { findEmailsOnSite, HOST_GAP_MS } = await import("./find-on-site");

type Site = Record<string, FetchedPage | string>;

/**
 * A fake web: pages by URL, a clock that only moves when the lookup sleeps,
 * and a log of what was requested when. The real fetchPage calls the gate
 * before each request; so does the fake.
 */
function web(site: Site) {
  let clock = 0;
  const requests: { url: string; at: number }[] = [];
  const sleep = vi.fn(async (ms: number) => {
    clock += ms;
  });
  const fetch = vi.fn(async (url: string, options: FetchOptions): Promise<FetchedPage> => {
    const target = new URL(url);
    const verdict = await options.gate(target);
    if (verdict !== "ok") return { ok: false, code: verdict === "robots" ? "robots" : "timeout" };
    requests.push({ url, at: clock });
    const answer = site[url];
    if (answer === undefined) return { ok: false, code: "http", status: 404 };
    return typeof answer === "string"
      ? { ok: true, url, status: 200, text: answer, truncated: false }
      : answer;
  });
  return { fetch, sleep, now: () => clock, requests };
}

describe("findEmailsOnSite", () => {
  it("reads robots.txt first and looks at the contact page when the home page has no box", async () => {
    const w = web({
      "https://firma.cz/":
        '<a href="/kontakt">Kontakt</a> <a href="/o-nas">O nás</a> <p>Vítejte</p>',
      "https://firma.cz/kontakt": '<a href="mailto:info@firma.cz">info@firma.cz</a> jana@firma.cz',
      "https://firma.cz/o-nas": "<p>jana@firma.cz</p>",
    });
    const result = await findEmailsOnSite("firma.cz", w);
    expect(result).toEqual({
      status: "found",
      primary: "info@firma.cz",
      extras: ["jana@firma.cz"],
      confidence: "high",
      sourceUrl: "https://firma.cz/kontakt",
      pages: 3,
    });
    expect(w.requests.map((r) => r.url)).toEqual([
      "https://firma.cz/robots.txt",
      "https://firma.cz/",
      "https://firma.cz/kontakt",
      "https://firma.cz/o-nas",
    ]);
  });

  it("asks one host at most once a second", async () => {
    const w = web({
      "https://firma.cz/": '<a href="/kontakt">Kontakt</a>',
      "https://firma.cz/kontakt": "<p>jana@firma.cz</p>",
    });
    await findEmailsOnSite("https://firma.cz/", w);
    const times = w.requests.map((r) => r.at);
    for (let i = 1; i < times.length; i++) {
      expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(HOST_GAP_MS);
    }
  });

  it("honours Crawl-delay (up to 5 s)", async () => {
    const w = web({
      "https://firma.cz/robots.txt": "User-agent: *\nCrawl-delay: 3\n",
      "https://firma.cz/": "<p>no address</p>",
    });
    await findEmailsOnSite("https://firma.cz/", w);
    expect(w.requests[1]!.at - w.requests[0]!.at).toBe(3_000);
  });

  it("stops at the home page when it has a general box of the company", async () => {
    const w = web({
      "https://firma.cz/": '<a href="/kontakt">Kontakt</a> <a href="mailto:info@firma.cz">x</a>',
    });
    const result = await findEmailsOnSite("https://firma.cz/", w);
    expect(result).toMatchObject({ status: "found", primary: "info@firma.cz", pages: 1 });
    expect(w.requests.map((r) => r.url)).not.toContain("https://firma.cz/kontakt");
  });

  it("does not fetch what robots.txt forbids", async () => {
    const all = web({
      "https://firma.cz/robots.txt": "User-agent: *\nDisallow: /\n",
      "https://firma.cz/": "<p>info@firma.cz</p>",
    });
    expect(await findEmailsOnSite("https://firma.cz/", all)).toEqual({
      status: "failed",
      reason: "robots",
      pages: 0,
    });
    expect(all.requests.map((r) => r.url)).toEqual(["https://firma.cz/robots.txt"]);

    const ours = web({
      "https://firma.cz/robots.txt": "User-agent: GradusBot\nDisallow: /kontakt\n",
      "https://firma.cz/": '<a href="/kontakt">Kontakt</a> jana@firma.cz',
      "https://firma.cz/kontakt": "<p>info@firma.cz</p>",
    });
    expect(await findEmailsOnSite("https://firma.cz/", ours)).toMatchObject({
      status: "found",
      primary: "jana@firma.cz",
    });
    expect(ours.requests.map((r) => r.url)).not.toContain("https://firma.cz/kontakt");
  });

  it("treats an unreachable robots.txt as no, a missing one as yes", async () => {
    const down = web({
      "https://firma.cz/robots.txt": { ok: false, code: "http", status: 503 },
      "https://firma.cz/": "<p>info@firma.cz</p>",
    });
    expect(await findEmailsOnSite("https://firma.cz/", down)).toMatchObject({
      status: "failed",
      reason: "robots",
    });
    const timeout = web({
      "https://firma.cz/robots.txt": { ok: false, code: "timeout" },
    });
    expect(await findEmailsOnSite("https://firma.cz/", timeout)).toMatchObject({
      reason: "robots",
    });
    const missing = web({ "https://firma.cz/": "<p>info@firma.cz</p>" });
    expect(await findEmailsOnSite("https://firma.cz/", missing)).toMatchObject({ status: "found" });
  });

  it("says why it failed or that there was nothing", async () => {
    expect(await findEmailsOnSite("http://localhost/", web({}))).toEqual({
      status: "failed",
      reason: "blocked",
      pages: 0,
    });
    expect(await findEmailsOnSite("ftp://firma.cz/", web({}))).toMatchObject({ reason: "invalid" });
    expect(
      await findEmailsOnSite(
        "https://firma.cz/",
        web({ "https://firma.cz/": { ok: false, code: "notHtml" } }),
      ),
    ).toMatchObject({ status: "failed", reason: "not_html" });
    expect(
      await findEmailsOnSite("https://firma.cz/", web({ "https://firma.cz/": "<p>Volejte</p>" })),
    ).toEqual({ status: "none", reason: "no_email", pages: 1 });
  });

  it("starts no new request after its deadline", async () => {
    const w = web({
      "https://firma.cz/": '<a href="/kontakt">Kontakt</a>',
      "https://firma.cz/kontakt": "<p>info@firma.cz</p>",
    });
    const result = await findEmailsOnSite("https://firma.cz/", { ...w, deadline: 1_500 });
    expect(result).toEqual({ status: "none", reason: "no_email", pages: 1 });
  });
});

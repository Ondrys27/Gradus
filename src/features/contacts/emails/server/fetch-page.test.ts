// @vitest-environment node
import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { fetchPage, guardedLookup, normalizeWebsite, PAGE_MAX_BYTES, userAgent } =
  await import("./fetch-page");

const open = async () => "ok" as const;

describe("normalizeWebsite", () => {
  it("adds https to a bare domain and keeps http(s) only", () => {
    expect(normalizeWebsite("firma.cz")).toMatchObject({ ok: true });
    const ok = normalizeWebsite(" http://www.firma.cz/#top ");
    expect(ok.ok && ok.url.toString()).toBe("http://www.firma.cz/");
    for (const url of [
      "ftp://firma.cz",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:text/html,x",
    ]) {
      expect(normalizeWebsite(url), url).toEqual({ ok: false, reason: "invalid" });
    }
    expect(normalizeWebsite("https://user:pw@firma.cz")).toEqual({ ok: false, reason: "invalid" });
    expect(normalizeWebsite("")).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses internal names, private addresses and odd ports", () => {
    for (const url of [
      "http://localhost/",
      "http://intranet/",
      "http://printer.local/",
      "http://db.internal/",
      "http://router.lan/",
      "http://127.0.0.1/",
      "http://2130706433/",
      "http://0x7f.1/",
      "http://10.0.0.5/",
      "http://172.16.3.4/",
      "http://192.168.1.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://100.64.0.1/",
      "http://[::1]/",
      "http://[fd00::1]/",
      "http://[::ffff:192.168.0.1]/",
      "http://firma.cz:8080/",
      "https://firma.cz:80/",
    ]) {
      expect(normalizeWebsite(url), url).toEqual({ ok: false, reason: "blocked" });
    }
    expect(normalizeWebsite("http://firma.cz:80/")).toMatchObject({ ok: true });
    expect(normalizeWebsite("https://93.184.216.34/")).toMatchObject({ ok: true });
  });

  it("lets tests reach loopback on any port, and nothing else private", () => {
    expect(normalizeWebsite("http://127.0.0.1:4599/", { allowLoopback: true })).toMatchObject({
      ok: true,
    });
    expect(normalizeWebsite("http://10.0.0.1:4599/", { allowLoopback: true })).toEqual({
      ok: false,
      reason: "blocked",
    });
    expect(normalizeWebsite("http://localhost:4599/", { allowLoopback: true })).toEqual({
      ok: false,
      reason: "blocked",
    });
  });
});

describe("guardedLookup", () => {
  function lookupOf(addresses: string[], allowLoopback = false) {
    const lookup = guardedLookup(async () => addresses, { allowLoopback });
    return new Promise<{ error: Error | null; result: unknown }>((resolve) => {
      (
        lookup as unknown as (
          h: string,
          o: object,
          cb: (e: Error | null, r?: unknown) => void,
        ) => void
      )("firma.cz", { all: true }, (error, result) => resolve({ error, result }));
    });
  }

  it("hands the socket only public addresses", async () => {
    expect(await lookupOf(["93.184.216.34"])).toEqual({
      error: null,
      result: [{ address: "93.184.216.34", family: 4 }],
    });
  });

  it("fails when any address of the name is internal (DNS rebinding)", async () => {
    for (const addresses of [["10.0.0.1"], ["93.184.216.34", "127.0.0.1"], ["::1"], []]) {
      expect((await lookupOf(addresses)).error?.message, addresses.join()).toBe("blocked");
    }
    expect((await lookupOf(["127.0.0.1"], true)).error).toBeNull();
  });
});

describe("fetchPage against a local website", () => {
  let server: http.Server;
  let base: string;
  const seen: string[] = [];

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      seen.push(`${request.url} ${request.headers["user-agent"]}`);
      const url = request.url ?? "/";
      if (url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end("<p>info@firma.cz</p>");
      } else if (url === "/missing") {
        response.writeHead(404, { "content-type": "text/html" });
        response.end("no");
      } else if (url === "/to-metadata") {
        response.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" });
        response.end();
      } else if (url === "/to-file") {
        response.writeHead(301, { location: "file:///etc/passwd" });
        response.end();
      } else if (url.startsWith("/loop")) {
        const n = Number(url.slice(5) || "0");
        response.writeHead(302, { location: `/loop${n + 1}` });
        response.end();
      } else if (url === "/to-home") {
        response.writeHead(302, { location: "/" });
        response.end();
      } else if (url === "/big") {
        response.writeHead(200, { "content-type": "text/html" });
        response.end("x".repeat(PAGE_MAX_BYTES * 3));
      } else if (url === "/gzip") {
        response.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
        response.end(zlib.gzipSync("<p>obchod@firma.cz</p>"));
      } else if (url === "/bomb") {
        response.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
        response.end(zlib.gzipSync(Buffer.alloc(20 * 1024 * 1024, 0x61)));
      } else if (url === "/image") {
        response.writeHead(200, { "content-type": "image/png" });
        response.end(Buffer.alloc(10));
      } else if (url === "/cp1250") {
        response.writeHead(200, { "content-type": "text/html; charset=windows-1250" });
        // "Účetní" in windows-1250.
        response.end(Buffer.from([0xda, 0xe8, 0x65, 0x74, 0x6e, 0xed]));
      } else if (url === "/slow") {
        setTimeout(() => {
          response.writeHead(200, { "content-type": "text/html" });
          response.end("late");
        }, 1_000);
      } else {
        response.writeHead(500);
        response.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const page = (path: string, extra: Partial<Parameters<typeof fetchPage>[1]> = {}) =>
    fetchPage(`${base}${path}`, { allowLoopback: true, gate: open, kind: "page", ...extra });

  it("downloads a page with our own User-Agent", async () => {
    const result = await page("/");
    expect(result).toMatchObject({ ok: true, status: 200, text: "<p>info@firma.cz</p>" });
    expect(seen.at(-1)).toBe(`/ ${userAgent()}`);
    expect(userAgent()).toMatch(/GradusBot\/1\.0/);
  });

  it("never reaches a loopback website without the test switch", async () => {
    expect(await fetchPage(`${base}/`, { gate: open, kind: "page" })).toEqual({
      ok: false,
      code: "blocked",
    });
  });

  it("checks every redirect: no internal addresses, no other schemes, at most three", async () => {
    expect(await page("/to-metadata")).toEqual({ ok: false, code: "blocked" });
    expect(await page("/to-file")).toEqual({ ok: false, code: "invalid" });
    expect(await page("/loop0")).toEqual({ ok: false, code: "redirects" });
    expect(await page("/to-home")).toMatchObject({ ok: true, url: `${base}/` });
  });

  it("asks the gate (robots, politeness) before every request, redirects included", async () => {
    const gate = vi.fn(async (url: URL) =>
      url.pathname === "/" ? ("robots" as const) : ("ok" as const),
    );
    expect(await page("/to-home", { gate })).toEqual({ ok: false, code: "robots" });
    expect(gate.mock.calls.map(([url]) => url.pathname)).toEqual(["/to-home", "/"]);
  });

  it("cuts a long page at 500 kB, also when it comes compressed", async () => {
    const big = await page("/big");
    expect(big.ok && big.text.length).toBe(PAGE_MAX_BYTES);
    expect(big.ok && big.truncated).toBe(true);
    const bomb = await page("/bomb");
    expect(bomb.ok && bomb.text.length).toBe(PAGE_MAX_BYTES);
    expect(await page("/gzip")).toMatchObject({ ok: true, text: "<p>obchod@firma.cz</p>" });
  });

  it("refuses what is not a page and answers with HTTP errors as such", async () => {
    expect(await page("/image")).toEqual({ ok: false, code: "notHtml", status: 200 });
    expect(await page("/missing")).toEqual({ ok: false, code: "http", status: 404 });
    // robots.txt may be any text.
    expect(await page("/image", { kind: "robots" })).toMatchObject({ ok: true });
  });

  it("decodes the page's own charset", async () => {
    expect(await page("/cp1250")).toMatchObject({ ok: true, text: "Účetní" });
  });

  it("gives up after its time", async () => {
    expect(await page("/slow", { timeoutMs: 200 })).toEqual({ ok: false, code: "timeout" });
  });

  it("refuses a public-looking name that resolves inside", async () => {
    const resolve = vi.fn(async () => ["127.0.0.1"]);
    expect(
      await fetchPage("http://rebind.example.net/", { gate: open, kind: "page", resolve }),
    ).toEqual({ ok: false, code: "blocked" });
    expect(resolve).toHaveBeenCalledWith("rebind.example.net");
  });
});

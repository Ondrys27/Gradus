import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  cleanAddress,
  contactPageLinks,
  decodeCloudflare,
  deobfuscate,
  extractEmailCandidates,
  mergeCandidates,
  onSiteDomain,
  pickEmails,
} from "./extract";

const FIXTURES = path.resolve(__dirname, "../../../../tests/fixtures/emails");

type Expected =
  | { site: string; primary: null }
  | { site: string; primary: string; extras: string[]; confidence: "high" | "medium" | "low" };

const expected = JSON.parse(readFileSync(path.join(FIXTURES, "expected.json"), "utf8")) as Record<
  string,
  Expected
>;

describe("the 20 sample pages", () => {
  const files = readdirSync(FIXTURES).filter((name) => name.endsWith(".html"));

  it("are all there and all described", () => {
    expect(files).toHaveLength(20);
    expect(Object.keys(expected).sort()).toEqual([...files].sort());
  });

  it.each(files)("%s", (file) => {
    const html = readFileSync(path.join(FIXTURES, file), "utf8");
    const want = expected[file]!;
    const site = new URL(want.site);
    const candidates = extractEmailCandidates(html, { url: site.toString(), kind: "home" });
    const picked = pickEmails(candidates, [site.hostname]);
    if (want.primary === null) {
      expect(picked).toBeNull();
      return;
    }
    expect(picked).toEqual({
      primary: want.primary,
      extras: want.extras,
      confidence: want.confidence,
      sourceUrl: site.toString(),
    });
  });
});

describe("cleanAddress", () => {
  it("keeps a company's address in lower case", () => {
    expect(cleanAddress(" Info@Firma.CZ. ")).toBe("info@firma.cz");
    expect(cleanAddress("mailto:obchod@firma.cz")).toBe("obchod@firma.cz");
  });

  it("drops robots, placeholders, file names and the services a site runs on", () => {
    for (const address of [
      "noreply@firma.cz",
      "no-reply@firma.cz",
      "noreply.objednavky@firma.cz",
      "mailer-daemon@firma.cz",
      "priklad@firma.cz",
      "jmeno.prijmeni@firma.cz",
      "info@example.com",
      "vas@domena.cz",
      "logo@2x.png",
      "a@b.css",
      "0123456789abcdef0123456789abcdef@o1.ingest.sentry.io",
      "x@sentry.io",
      "support@wix.com",
      "info@wordpress.com",
      "not an address",
      "a..b@firma.cz",
      `${"a".repeat(250)}@firma.cz`,
    ]) {
      expect(cleanAddress(address), address).toBeNull();
    }
  });
});

describe("decoding", () => {
  it("reads Cloudflare's protected addresses", () => {
    const key = 0x2b;
    const hex =
      key.toString(16).padStart(2, "0") +
      [..."info@firma.cz"]
        .map((c) => (c.charCodeAt(0) ^ key).toString(16).padStart(2, "0"))
        .join("");
    expect(decodeCloudflare(hex)).toBe("info@firma.cz");
    expect(decodeCloudflare("zz")).toBeNull();
  });

  it("turns (at) and (dot) into an address", () => {
    expect(deobfuscate("info (at) firma (dot) cz")).toBe("info@firma.cz");
    expect(deobfuscate("info [AT] firma.cz")).toBe("info@firma.cz");
    expect(deobfuscate("obchod{zavinac}firma{tecka}cz")).toBe("obchod@firma.cz");
    expect(deobfuscate("Přijďte v (at)elier")).toBe("Přijďte v@elier");
  });
});

describe("onSiteDomain", () => {
  it("knows the website's own domain, its subdomains and the parent", () => {
    expect(onSiteDomain("firma.cz", ["www.firma.cz"])).toBe(true);
    expect(onSiteDomain("firma.cz", ["eshop.firma.cz"])).toBe(true);
    expect(onSiteDomain("mail.firma.cz", ["firma.cz"])).toBe(true);
    expect(onSiteDomain("firma-praha.cz", ["firma.cz"])).toBe(false);
    expect(onSiteDomain("jinafirma.cz", ["firma.cz"])).toBe(false);
  });
});

describe("pickEmails over several pages", () => {
  it("prefers the contact page's mention and counts both pages", () => {
    const home = extractEmailCandidates("<p>jana@firma.cz</p>", {
      url: "https://firma.cz/",
      kind: "home",
    });
    const contact = extractEmailCandidates(
      '<a href="mailto:jana@firma.cz">Jana</a> <p>info@firma.cz</p>',
      { url: "https://firma.cz/kontakt", kind: "contact" },
    );
    const merged = mergeCandidates([home, contact]);
    expect(merged.find((c) => c.address === "jana@firma.cz")).toMatchObject({
      count: 2,
      mailto: true,
      pageKind: "contact",
      pageUrl: "https://firma.cz/kontakt",
    });
    expect(pickEmails(merged, ["firma.cz"])).toEqual({
      primary: "info@firma.cz",
      extras: ["jana@firma.cz"],
      confidence: "high",
      sourceUrl: "https://firma.cz/kontakt",
    });
  });

  it("keeps at most four more addresses and never another company's", () => {
    const html = [
      "a@firma.cz",
      "b@firma.cz",
      "c@firma.cz",
      "d@firma.cz",
      "e@firma.cz",
      "f@firma.cz",
      '<a href="mailto:x@agentura.cz">web</a>',
    ].join(" ");
    const picked = pickEmails(
      extractEmailCandidates(html, { url: "https://firma.cz/", kind: "home" }),
      ["firma.cz"],
    );
    expect(picked?.extras).toHaveLength(4);
    expect(picked?.extras).not.toContain("x@agentura.cz");
    expect(picked?.confidence).toBe("medium");
  });

  it("never keeps a person's address of another company, even when nothing else is there", () => {
    const only = (html: string) =>
      pickEmails(extractEmailCandidates(html, { url: "https://firma.cz/", kind: "home" }), [
        "firma.cz",
      ]);
    // The web agency's designer in the footer is a third party's personal address.
    expect(only('Web vytvořil <a href="mailto:jan.dvorak@webagentura.cz">Jan</a>')).toBeNull();
    // A general box of another domain is still the company's own (fixture 11).
    expect(only('<a href="mailto:servis@firma-group.cz">servis</a>')?.primary).toBe(
      "servis@firma-group.cz",
    );
  });
});

describe("contactPageLinks", () => {
  it("finds contact pages first, then about us and impressum, on the same site only", () => {
    const html = `
      <a href="/">Úvod</a>
      <a href="/o-nas">O nás</a>
      <a href="https://www.firma.cz/kontakty/">Kontakty</a>
      <a href="https://facebook.com/firma/contact">Facebook</a>
      <a href="/impressum#top">Impressum</a>
      <a href="/cenik.pdf">Kontaktní ceník</a>
      <a href="mailto:info@firma.cz">info</a>
      <a href="/kontakty/">znovu</a>`;
    expect(contactPageLinks(html, "https://firma.cz/")).toEqual([
      "https://www.firma.cz/kontakty/",
      "https://firma.cz/o-nas",
    ]);
    expect(contactPageLinks(html, "https://firma.cz/", 3)).toContain("https://firma.cz/impressum");
  });

  it("recognises the link text, not only the address", () => {
    expect(
      contactPageLinks('<a href="/page?id=7">Kontaktujte nás</a>', "https://firma.cz/"),
    ).toEqual(["https://firma.cz/page?id=7"]);
    expect(contactPageLinks('<a href="/about-us">About</a>', "not a url")).toEqual([]);
  });
});

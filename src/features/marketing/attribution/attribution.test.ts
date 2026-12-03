import { describe, expect, it } from "vitest";
import {
  attributionFromRequest,
  attributionRow,
  decodeAttribution,
  deviceOf,
  encodeAttribution,
  firstTouch,
  isBot,
  mayTakeFirstTouch,
  referrerDomainOf,
} from "./attribution";

/** The administration's address, built so this file does not link to it (not-linked.test.ts). */
const ADMIN = ["", "admin"].join("/");
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const NOW = new Date("2026-12-03T10:00:00Z");

function visit(url: string, referer: string | null = null, userAgent = IPHONE) {
  return attributionFromRequest({ url: new URL(url), referer, country: "cz", userAgent, now: NOW });
}

describe("the first touch of a request", () => {
  it("takes the UTM parameters, the first page, the country, the device and the codes", () => {
    const value = visit(
      "https://gradusgo.com/cenik?utm_source=IG&utm_medium=Social&utm_campaign=Launch-Dec&utm_content=video-boss-employee&utm_term=crm&kod=jan-2026&utm_id=ab12cd",
      "https://l.instagram.com/?u=https%3A%2F%2Fgradusgo.com",
    );
    expect(value).toEqual({
      channel: "instagram",
      utmSource: "ig",
      utmMedium: "social",
      utmCampaign: "launch-dec",
      utmContent: "video-boss-employee",
      utmTerm: "crm",
      referrerDomain: "instagram.com",
      landingPage: "/cenik",
      country: "CZ",
      device: "mobile",
      promoCode: "JAN2026",
      linkCode: "ab12cd",
      at: NOW.toISOString(),
    });
  });

  it("keeps only the referrer's domain and nothing from our own site", () => {
    expect(referrerDomainOf("https://www.google.cz/search?q=gradus+crm", "gradusgo.com")).toBe("google.cz");
    expect(referrerDomainOf("https://gradusgo.com/cenik", "gradusgo.com")).toBeNull();
    expect(referrerDomainOf("https://www.gradusgo.com/", "gradusgo.com")).toBeNull();
    expect(referrerDomainOf("not a url", "gradusgo.com")).toBeNull();
    const value = visit("https://gradusgo.com/", "https://www.google.cz/search?q=crm", MAC);
    expect(value.channel).toBe("google");
    expect(value.referrerDomain).toBe("google.cz");
    expect(value.device).toBe("desktop");
    expect(JSON.stringify(value)).not.toContain("search?q");
  });

  it("calls a visit without source or referrer direct and refuses odd codes", () => {
    const value = visit("https://gradusgo.com/?utm_id=../../x&kod=!!");
    expect(value.channel).toBe("direct");
    expect(value.linkCode).toBeNull();
    expect(value.promoCode).toBeNull();
    expect(value.country).toBe("CZ");
  });

  it("tells phones from computers", () => {
    expect(deviceOf(IPHONE)).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile")).toBe("mobile");
    expect(deviceOf(MAC)).toBe("desktop");
    expect(deviceOf(null)).toBeNull();
  });
});

describe("who takes a first touch", () => {
  const page = { method: "GET", pathname: "/", signedIn: false, hasCookie: false, routerRequest: false, userAgent: MAC };

  it("is a person opening a page of the website for the first time", () => {
    expect(mayTakeFirstTouch(page)).toBe(true);
    expect(mayTakeFirstTouch({ ...page, pathname: "/en/pricing" })).toBe(true);
    expect(mayTakeFirstTouch({ ...page, pathname: "/registrace" })).toBe(true);
  });

  it("never twice, never signed in, never the app, the API, a short link or a robot", () => {
    expect(mayTakeFirstTouch({ ...page, hasCookie: true })).toBe(false);
    expect(mayTakeFirstTouch({ ...page, signedIn: true })).toBe(false);
    expect(mayTakeFirstTouch({ ...page, routerRequest: true })).toBe(false);
    expect(mayTakeFirstTouch({ ...page, method: "POST" })).toBe(false);
    for (const pathname of ["/app", "/app/kontakty", "/api/t", ADMIN, "/s/jana", "/x/ab12cd", "/oauth/authorize"]) {
      expect(mayTakeFirstTouch({ ...page, pathname }), pathname).toBe(false);
    }
    expect(isBot("facebookexternalhit/1.1")).toBe(true);
    expect(isBot("Googlebot/2.1")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(mayTakeFirstTouch({ ...page, userAgent: "Twitterbot/1.0" })).toBe(false);
    // Headless Chrome of the end-to-end tests is a person.
    expect(isBot("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0 Safari/537.36")).toBe(false);
  });
});

describe("the cookie", () => {
  it("keeps the first touch through encoding and decoding", () => {
    const value = visit(
      "https://gradusgo.com/?utm_source=facebook&utm_campaign=žlutý-kůň&utm_content=a,b;c",
      "https://lm.facebook.com/",
    );
    const raw = encodeAttribution(value);
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeAttribution(raw)).toEqual(value);
  });

  it("ignores a broken, foreign or oversized value", () => {
    expect(decodeAttribution(null)).toBeNull();
    expect(decodeAttribution("not-base64-json")).toBeNull();
    expect(decodeAttribution(btoa(JSON.stringify({ v: 9, ch: "x", at: NOW.toISOString() })))).toBeNull();
    expect(decodeAttribution(btoa(JSON.stringify({ v: 1, at: NOW.toISOString() })))).toBeNull();
    expect(decodeAttribution("a".repeat(4000))).toBeNull();
  });

  it("cleans a forged value like a fresh visit", () => {
    const forged = btoa(JSON.stringify({ v: 1, ch: "direct", at: NOW.toISOString(), c: " Launch\u0007 " }));
    expect(decodeAttribution(forged)?.utmCampaign).toBe("launch");
  });

  it("lets the first touch win over later visits", () => {
    const first = visit("https://gradusgo.com/?utm_source=ig&utm_campaign=one");
    const later = visit("https://gradusgo.com/cenik?utm_source=facebook&utm_campaign=two");
    expect(firstTouch(first, later)).toBe(first);
    expect(firstTouch(null, later)).toBe(later);
    expect(firstTouch(decodeAttribution(encodeAttribution(first)), later).utmCampaign).toBe("one");
  });
});

describe("the stored row", () => {
  it("is the first touch, with a partner's code taken later when it had none", () => {
    const first = visit("https://gradusgo.com/?utm_source=ig&utm_campaign=one");
    const row = attributionRow(first, { country: "SK", userAgent: MAC, promoCode: "LATER1" });
    expect(row).toMatchObject({
      channel: "instagram",
      utm_campaign: "one",
      country: "CZ",
      device: "mobile",
      promo_code: "LATER1",
      first_touch_at: NOW.toISOString(),
    });
    expect(Object.keys(row)).not.toContain("ip");
  });

  it("without a cookie says what the request knows: direct, the country and the device", () => {
    const row = attributionRow(null, { country: "SK", userAgent: MAC, promoCode: null });
    expect(row).toMatchObject({ channel: "direct", country: "SK", device: "desktop", landing_page: null });
  });
});

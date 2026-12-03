import { promoCodeFromParam } from "@/features/promo/link";
import { CHANNEL_PATTERN, cleanHost, DIRECT_SOURCE, normalizeSource } from "./sources";

/**
 * The first touch of a visitor (34.3): where they came from the first time
 * they opened the website, kept 30 days in a first-party cookie and stored
 * with the waitlist entry or the new account. Only what the address and the
 * request already say: the UTM parameters, the referrer's domain, the first
 * page, the country from Vercel's header, phone or computer, a partner's
 * code and the code of a tracked link. Never an IP address, nothing about
 * other sites. Pure: the middleware writes it, the server actions read it.
 */

export const ATTRIBUTION_COOKIE = "gradus_attr";
export const ATTRIBUTION_MAX_AGE = 30 * 24 * 60 * 60;
/** The version of the stored shape; another one is ignored (a new first touch is taken). */
const VERSION = 1;

export const DEVICES = ["mobile", "desktop"] as const;
export type Device = (typeof DEVICES)[number];

export type Attribution = {
  /** The channel (sources.ts): instagram, google, partner, direct… */
  channel: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  /** Only the domain of the page that sent the visitor, never the whole address. */
  referrerDomain: string | null;
  /** The first page, without its query. */
  landingPage: string | null;
  country: string | null;
  device: Device | null;
  /** A partner's or promo code from `?kod=`. */
  promoCode: string | null;
  /** The code of a tracked link (`utm_id`, the short link /x/<code>). */
  linkCode: string | null;
  /** When the first touch happened, ISO. */
  at: string;
};

const MAX_VALUE = 100;
const LINK_CODE = /^[a-z0-9]{4,12}$/;

/** A UTM value as it is stored: lower case, trimmed, no control characters, at most 100 characters. */
export function utmValue(value: string | null | undefined): string | null {
  if (!value) return null;
  const clean = value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .toLowerCase()
    .slice(0, MAX_VALUE);
  return clean || null;
}

/** Phone or computer from the browser's own description (tablets count as phones). */
export function deviceOf(userAgent: string | null | undefined): Device | null {
  if (!userAgent) return null;
  return /Mobi|Android|iPhone|iPod|iPad|Windows Phone|webOS|BlackBerry/i.test(userAgent)
    ? "mobile"
    : "desktop";
}

/** Robots and link previews (a post on a social network fetches the page): no first touch, no click. */
export function isBot(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true;
  return /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|skype|curl|wget|python|lighthouse|pingdom|monitor/i.test(
    userAgent,
  );
}

/** The referrer's domain, unless it is our own site (then the visit came from inside). */
export function referrerDomainOf(referer: string | null | undefined, ownHost: string): string | null {
  if (!referer) return null;
  let host: string;
  try {
    host = new URL(referer).hostname.toLowerCase();
  } catch {
    return null;
  }
  const own = ownHost.toLowerCase().split(":")[0]!;
  if (host === own || host.endsWith(`.${own}`) || own.endsWith(`.${host}`)) return null;
  return cleanHost(host);
}

/** The first touch of this request. */
export function attributionFromRequest(input: {
  url: URL;
  referer: string | null;
  country: string | null;
  userAgent: string | null;
  now?: Date;
}): Attribution {
  const params = input.url.searchParams;
  const utmSource = utmValue(params.get("utm_source"));
  const referrerDomain = referrerDomainOf(input.referer, input.url.host);
  const linkCode = utmValue(params.get("utm_id"));
  const country = (input.country ?? "").trim().toUpperCase();
  return {
    channel: normalizeSource(utmSource, referrerDomain),
    utmSource,
    utmMedium: utmValue(params.get("utm_medium")),
    utmCampaign: utmValue(params.get("utm_campaign")),
    utmContent: utmValue(params.get("utm_content")),
    utmTerm: utmValue(params.get("utm_term")),
    referrerDomain,
    landingPage: input.url.pathname.slice(0, 200) || "/",
    country: /^[A-Z]{2}$/.test(country) ? country : null,
    device: deviceOf(input.userAgent),
    promoCode: promoCodeFromParam(params.get("kod")),
    linkCode: linkCode && LINK_CODE.test(linkCode) ? linkCode : null,
    at: (input.now ?? new Date()).toISOString(),
  };
}

/** Paths whose visit is no first touch of the website. */
const NOT_THE_WEBSITE =
  /^\/(api|app|admin|s|x|oauth|_next|\.well-known|auth|manifest|offline|sw\.js|favicon)(\/|$)/;

/**
 * Whether this request may take the first touch: a page of the website
 * opened by a person who is not signed in and has no first touch yet. Not a
 * prefetch or a request of the router (they carry no referrer of their own).
 */
export function mayTakeFirstTouch(input: {
  method: string;
  pathname: string;
  signedIn: boolean;
  hasCookie: boolean;
  /** A prefetch or an RSC request of the router. */
  routerRequest: boolean;
  userAgent: string | null;
}): boolean {
  if (input.method !== "GET" || input.signedIn || input.hasCookie || input.routerRequest) return false;
  if (NOT_THE_WEBSITE.test(input.pathname)) return false;
  return !isBot(input.userAgent);
}

type Stored = {
  v: number;
  ch: string;
  s?: string;
  m?: string;
  c?: string;
  ct?: string;
  t?: string;
  r?: string;
  l?: string;
  co?: string;
  d?: string;
  k?: string;
  i?: string;
  at: string;
};

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "===".slice((padded.length + 3) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** The cookie's value: short keys, JSON, base64url (no characters a cookie may not hold). */
export function encodeAttribution(value: Attribution): string {
  const stored: Stored = { v: VERSION, ch: value.channel, at: value.at };
  const put = (key: keyof Stored, item: string | null) => {
    if (item) (stored as Record<string, unknown>)[key] = item;
  };
  put("s", value.utmSource);
  put("m", value.utmMedium);
  put("c", value.utmCampaign);
  put("ct", value.utmContent);
  put("t", value.utmTerm);
  put("r", value.referrerDomain);
  put("l", value.landingPage);
  put("co", value.country);
  put("d", value.device);
  put("k", value.promoCode);
  put("i", value.linkCode);
  return toBase64Url(JSON.stringify(stored));
}

const text = (value: unknown, max = MAX_VALUE) =>
  typeof value === "string" && value.length > 0 && value.length <= max ? value : null;

/** The stored first touch, or null for a value that is missing, broken or of another version. */
export function decodeAttribution(raw: string | null | undefined): Attribution | null {
  if (!raw || raw.length > 3000) return null;
  let stored: Partial<Stored>;
  try {
    stored = JSON.parse(fromBase64Url(raw)) as Partial<Stored>;
  } catch {
    return null;
  }
  if (!stored || stored.v !== VERSION) return null;
  const channel = text(stored.ch, 60);
  const at = text(stored.at, 40);
  if (!channel || !at || Number.isNaN(Date.parse(at))) return null;
  const device = stored.d === "mobile" || stored.d === "desktop" ? stored.d : null;
  const country = text(stored.co, 2);
  const linkCode = text(stored.i, 12);
  const promo = text(stored.k, 16);
  return {
    channel,
    utmSource: utmValue(text(stored.s)),
    utmMedium: utmValue(text(stored.m)),
    utmCampaign: utmValue(text(stored.c)),
    utmContent: utmValue(text(stored.ct)),
    utmTerm: utmValue(text(stored.t)),
    referrerDomain: text(stored.r),
    landingPage: text(stored.l, 200),
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    device,
    promoCode: promo && /^[A-Z0-9]{4,16}$/.test(promo) ? promo : null,
    linkCode: linkCode && LINK_CODE.test(linkCode) ? linkCode : null,
    at,
  };
}

/** First touch wins: a stored one stays, whatever the later visits bring. */
export function firstTouch(stored: Attribution | null, current: Attribution): Attribution {
  return stored ?? current;
}

/**
 * What goes into the database with a waitlist entry or a new account: the
 * first touch; without one (cookies blocked) what this very request says,
 * which is the country and the device at least. A partner's code taken later
 * (the promo cookie) fills a first touch that had none.
 */
export function attributionRow(
  stored: Attribution | null,
  fallback: { country: string | null; userAgent: string | null; promoCode: string | null },
) {
  const value: Attribution =
    stored ??
    ({
      channel: normalizeSource(null, null),
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      utmContent: null,
      utmTerm: null,
      referrerDomain: null,
      landingPage: null,
      country: /^[A-Z]{2}$/.test(fallback.country ?? "") ? fallback.country : null,
      device: deviceOf(fallback.userAgent),
      promoCode: null,
      linkCode: null,
      at: new Date().toISOString(),
    } satisfies Attribution);
  // Every field as the database's checks accept it, or left out: a strange
  // value never costs a person their waitlist entry or account.
  const utm = (item: string | null) => (item && item.length <= MAX_VALUE ? item : null);
  return {
    channel: CHANNEL_PATTERN.test(value.channel) ? value.channel : DIRECT_SOURCE,
    utm_source: utm(value.utmSource),
    utm_medium: utm(value.utmMedium),
    utm_campaign: utm(value.utmCampaign),
    utm_content: utm(value.utmContent),
    utm_term: utm(value.utmTerm),
    referrer_domain:
      value.referrerDomain && /^[a-z0-9.-]{1,100}$/.test(value.referrerDomain) ? value.referrerDomain : null,
    landing_page:
      value.landingPage && value.landingPage.startsWith("/") && value.landingPage.length <= 200
        ? value.landingPage
        : null,
    country: value.country && /^[A-Z]{2}$/.test(value.country) ? value.country : null,
    device: value.device,
    promo_code: value.promoCode ?? fallback.promoCode,
    link_code: value.linkCode && LINK_CODE.test(value.linkCode) ? value.linkCode : null,
    first_touch_at: Number.isNaN(Date.parse(value.at)) ? null : value.at,
  };
}

export type AttributionRow = ReturnType<typeof attributionRow>;

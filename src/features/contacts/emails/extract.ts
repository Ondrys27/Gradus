/**
 * Finding a company's contact e-mail on its own website (31.3): which
 * addresses a page publishes and which of them is the best one. Pure
 * functions; the fetching and the politeness are in ./server.
 *
 * What counts: mailto: links, addresses in the visible text (also written as
 * "info (at) firma.cz" or with HTML entities), Cloudflare's protected
 * addresses and the e-mail of the page's structured data. What does not:
 * comments, scripts, styles and attributes (no "logo@2x.png"), no-reply
 * boxes, placeholders (example.com, priklad@…) and the services a website is
 * built on (Wix, Sentry, WordPress…).
 *
 * The best address: on the website's own domain before a free mailbox
 * (seznam.cz, gmail.com…), a general box (info@, kontakt@, obchod@, office@…)
 * before a person's, a mailto: link before plain text, the contact page
 * before the home page. An address of another company's domain is kept only
 * as a mailto: link of a general box and only when nothing better is there
 * (low confidence); a person's address of another domain never.
 */

export type PageKind = "home" | "contact";
export type EmailConfidence = "high" | "medium" | "low";

export type EmailCandidate = {
  address: string;
  /** The page it was found on (the first one). */
  pageUrl: string;
  pageKind: PageKind;
  /** Found as a mailto: link (or a protected address), not only in text. */
  mailto: boolean;
  /** How many times the pages show it. */
  count: number;
};

export type PickedEmails = {
  primary: string;
  /** Further addresses of the company, best first. */
  extras: string[];
  confidence: EmailConfidence;
  /** The page of the primary address. */
  sourceUrl: string;
};

/** Further addresses kept besides the primary one. */
export const MAX_EXTRA_EMAILS = 4;
const MAX_ADDRESS = 254;

const EMAIL_SOURCE =
  "[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,24}";
const EMAIL_IN_TEXT = new RegExp(`(?<![a-z0-9._%+-])${EMAIL_SOURCE}`, "gi");
const EMAIL_EXACT = new RegExp(`^${EMAIL_SOURCE}$`, "i");

/** Mailboxes of everyone, not of one company: allowed, after the company's own domain. */
const FREE_MAIL = new Set([
  "seznam.cz",
  "email.cz",
  "post.cz",
  "centrum.cz",
  "volny.cz",
  "atlas.cz",
  "tiscali.cz",
  "quick.cz",
  "azet.sk",
  "zoznam.sk",
  "centrum.sk",
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "outlook.cz",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "gmx.net",
  "gmx.de",
  "web.de",
  "t-online.de",
  "wp.pl",
  "o2.pl",
  "onet.pl",
  "interia.pl",
]);

/**
 * Services a website is built or watched with, and documentation domains:
 * their addresses are never the company's (exact domain or any subdomain).
 */
const THIRD_PARTY = [
  "example.com",
  "example.org",
  "example.net",
  "example.cz",
  "test.com",
  "domain.com",
  "domena.cz",
  "vasedomena.cz",
  "mojedomena.cz",
  "yourdomain.com",
  "mydomain.com",
  "email.com",
  "sentry.io",
  "sentry-next.wixpress.com",
  "wixpress.com",
  "wix.com",
  "squarespace.com",
  "webnode.cz",
  "webnode.com",
  "shoptet.cz",
  "wordpress.com",
  "wordpress.org",
  "wpengine.com",
  "jimdo.com",
  "weebly.com",
  "webflow.io",
  "godaddy.com",
  "cloudflare.com",
  "schema.org",
  "w3.org",
  "sentry.wixpress.com",
];

/** Local parts that are never anyone's: no-reply and robots, placeholders. */
const UNWANTED_LOCAL = new Set([
  "noreply",
  "no-reply",
  "no_reply",
  "donotreply",
  "do-not-reply",
  "do_not_reply",
  "mailer-daemon",
  "postmaster",
  "hostmaster",
  "abuse",
  "bounce",
  "bounces",
  "example",
  "priklad",
  "jmeno",
  "jmeno.prijmeni",
  "prijmeni",
  "name",
  "yourname",
  "your.name",
  "your-name",
  "youremail",
  "your.email",
  "your-email",
  "vas.email",
  "vasemail",
  "vas-email",
  "email.address",
  "user",
  "username",
  "john.doe",
  "jane.doe",
]);

/** General boxes of a company: the address to write to first. */
const GENERAL_LOCAL = new Set([
  "info",
  "informace",
  "kontakt",
  "kontakty",
  "contact",
  "contacts",
  "obchod",
  "office",
  "kancelar",
  "hello",
  "hi",
  "ahoj",
  "dobryden",
  "sales",
  "prodej",
  "objednavky",
  "objednavka",
  "orders",
  "rezervace",
  "reservations",
  "booking",
  "bookings",
  "recepce",
  "reception",
  "poptavka",
  "poptavky",
  "enquiries",
  "inquiries",
  "mail",
  "email",
  "firma",
  "sekretariat",
  "podatelna",
  "studio",
  "shop",
  "eshop",
  "servis",
  "team",
  "tym",
]);

const FILE_ENDING =
  /\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico|tiff?|css|js|mjs|json|xml|pdf|mp4|webm|mov|woff2?|ttf|eot|php|html?)$/i;

// ---------------------------------------------------------------------------
// Decoding
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  commat: "@",
  period: ".",
  dot: ".",
  hyphen: "-",
  dash: "-",
  lowbar: "_",
  plus: "+",
};

/** Numeric and the few named entities an address is hidden with. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});?/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** Cloudflare's e-mail protection: the first byte is the key of the others. */
export function decodeCloudflare(hex: string): string | null {
  if (!/^(?:[0-9a-f]{2}){2,200}$/i.test(hex)) return null;
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

const AT_WORDS = "at|zavinac|zavináč|zavinač|zavináć";
const DOT_WORDS = "dot|tecka|tečka";
const OPEN = "[\\[\\(\\{<]";
const CLOSE = "[\\]\\)\\}>]";

/** "info (at) firma (dot) cz", "info[zavináč]firma.cz" → "info@firma.cz". */
export function deobfuscate(text: string): string {
  return text
    .replace(new RegExp(`\\s*${OPEN}\\s*(?:${AT_WORDS})\\s*${CLOSE}\\s*`, "gi"), "@")
    .replace(new RegExp(`\\s*${OPEN}\\s*(?:${DOT_WORDS})\\s*${CLOSE}\\s*`, "gi"), ".");
}

/** The visible text of a page, plus its structured data; never scripts, styles or comments. */
export function visibleText(html: string): string {
  const jsonLd: string[] = [];
  const withoutScripts = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
      (_whole, attrs: string, body: string) => {
        if (/type\s*=\s*["']?application\/ld\+json/i.test(attrs)) jsonLd.push(body);
        return " ";
      },
    )
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<template\b[^>]*>[\s\S]*?<\/template\s*>/gi, " ");
  const text = withoutScripts.replace(/<[^>]*>/g, " ");
  return decodeEntities(`${text} ${jsonLd.join(" ")}`);
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

/** The host without "www." in lower case. */
export function bareHost(host: string): string {
  return host
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");
}

/** Whether an address's domain belongs to the website (the same domain or one inside the other). */
export function onSiteDomain(domain: string, siteHosts: readonly string[]): boolean {
  const d = bareHost(domain);
  return siteHosts.some((host) => {
    const h = bareHost(host);
    return d === h || h.endsWith(`.${d}`) || d.endsWith(`.${h}`);
  });
}

function domainIn(domain: string, list: readonly string[]): boolean {
  return list.some((entry) => domain === entry || domain.endsWith(`.${entry}`));
}

/** A clean address in lower case, or null when it is nobody's company address. */
export function cleanAddress(raw: string): string | null {
  const address = raw
    .trim()
    .replace(/^mailto:/i, "")
    .replace(/[.,;:]+$/, "")
    .toLowerCase();
  if (!address || address.length > MAX_ADDRESS || !EMAIL_EXACT.test(address)) return null;
  const at = address.lastIndexOf("@");
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  if (local.includes("..") || domain.includes("..")) return null;
  if (FILE_ENDING.test(address)) return null;
  if (UNWANTED_LOCAL.has(local) || /^(?:no-?reply|do-?not-?reply)[._+-]/.test(local)) return null;
  // Keys of error trackers and other generated ids, never a mailbox.
  if (/^[0-9a-f]{20,}$/.test(local)) return null;
  if (domainIn(domain, THIRD_PARTY)) return null;
  return address;
}

// ---------------------------------------------------------------------------
// Finding
// ---------------------------------------------------------------------------

/** Every address a page publishes, with where it was found. */
export function extractEmailCandidates(
  html: string,
  page: { url: string; kind: PageKind },
): EmailCandidate[] {
  const found = new Map<string, EmailCandidate>();
  const add = (raw: string, mailto: boolean) => {
    const address = cleanAddress(raw);
    if (!address) return;
    const known = found.get(address);
    if (known) {
      known.count += 1;
      known.mailto ||= mailto;
    } else {
      found.set(address, { address, pageUrl: page.url, pageKind: page.kind, mailto, count: 1 });
    }
  };

  const source = html.replace(/<!--[\s\S]*?-->/g, " ");
  // mailto: links (quoted or not), one or more recipients.
  for (const match of source.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const value = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!/^mailto:/i.test(value)) continue;
    let target = value.slice(7).split("?")[0] ?? "";
    try {
      target = decodeURIComponent(target);
    } catch {
      /* kept as it is */
    }
    for (const part of target.split(/[,;]/)) add(deobfuscate(part), true);
  }
  // Cloudflare's protected addresses (attribute and link form).
  for (const match of source.matchAll(
    /(?:data-cfemail\s*=\s*["']|\/cdn-cgi\/l\/email-protection#)([0-9a-f]+)/gi,
  )) {
    const decoded = decodeCloudflare(match[1] ?? "");
    if (decoded) add(decoded, true);
  }
  // The visible text, also with "(at)" and "(dot)".
  const text = deobfuscate(visibleText(source));
  for (const match of text.matchAll(EMAIL_IN_TEXT)) add(match[0], false);
  return [...found.values()];
}

/** Candidates of several pages as one list: the first page keeps the address, counts add up. */
export function mergeCandidates(lists: readonly EmailCandidate[][]): EmailCandidate[] {
  const merged = new Map<string, EmailCandidate>();
  for (const list of lists) {
    for (const candidate of list) {
      const known = merged.get(candidate.address);
      if (!known) {
        merged.set(candidate.address, { ...candidate });
        continue;
      }
      known.count += candidate.count;
      known.mailto ||= candidate.mailto;
      if (candidate.pageKind === "contact" && known.pageKind === "home") {
        known.pageKind = "contact";
        known.pageUrl = candidate.pageUrl;
      }
    }
  }
  return [...merged.values()];
}

type Ranked = EmailCandidate & { kind: "own" | "free" | "other"; general: boolean; score: number };

function rank(candidate: EmailCandidate, siteHosts: readonly string[]): Ranked {
  const at = candidate.address.lastIndexOf("@");
  const local = candidate.address.slice(0, at);
  const domain = candidate.address.slice(at + 1);
  const kind = onSiteDomain(domain, siteHosts) ? "own" : FREE_MAIL.has(domain) ? "free" : "other";
  const general = GENERAL_LOCAL.has(local.replace(/[._-]?\d+$/, ""));
  const score =
    (kind === "own" ? 50 : kind === "free" ? 25 : 0) +
    (general ? 20 : 0) +
    (candidate.mailto ? 10 : 0) +
    (candidate.pageKind === "contact" ? 5 : 0) +
    Math.min(candidate.count, 3);
  return { ...candidate, kind, general, score };
}

function confidenceOf(best: Ranked): EmailConfidence {
  if (best.kind === "own") return best.general || best.mailto ? "high" : "medium";
  if (best.kind === "free") return best.mailto || best.pageKind === "contact" ? "medium" : "low";
  return "low";
}

/**
 * The best address and the others worth keeping, or null. Another company's
 * domain only as a mailto: link of a general box and only when there is
 * nothing of the company's own or a free mailbox; it is never kept as a
 * further address.
 */
export function pickEmails(
  candidates: readonly EmailCandidate[],
  siteHosts: readonly string[],
): PickedEmails | null {
  const ranked = candidates
    .map((candidate) => rank(candidate, siteHosts))
    .sort((a, b) => b.score - a.score || a.address.localeCompare(b.address));
  const company = ranked.filter((item) => item.kind !== "other");
  // Another domain only as a general box (info@, servis@…): a person's address
  // there is a third party's (the web agency's designer), never kept (K31).
  const pool = company.length
    ? company
    : ranked.filter((item) => item.mailto && item.general).slice(0, 1);
  const best = pool[0];
  if (!best) return null;
  return {
    primary: best.address,
    extras: pool.slice(1, 1 + MAX_EXTRA_EMAILS).map((item) => item.address),
    confidence: confidenceOf(best),
    sourceUrl: best.pageUrl,
  };
}

// ---------------------------------------------------------------------------
// Where else to look
// ---------------------------------------------------------------------------

const CONTACT_WORDS = /(?:kontakt|contact)/;
const ABOUT_WORDS = /(?:o-nas|onas|o_nas|o-firme|about|impressum|imprint)/;

function plain(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, "-");
}

/**
 * Up to `max` pages of the same website whose address or link text speaks of
 * contact (first) or of the company (about us, impressum), without files.
 */
export function contactPageLinks(html: string, baseUrl: string, max = 2): string[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  // One page once, with or without www.
  const pageKey = (url: URL) => `${bareHost(url.hostname)}${url.pathname}${url.search}`;
  const self = pageKey(base);
  const scored = new Map<string, { url: string; score: number }>();
  const source = html.replace(/<!--[\s\S]*?-->/g, " ");
  for (const match of source.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const attrs = match[1] ?? "";
    const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const raw = decodeEntities(href?.[1] ?? href?.[2] ?? href?.[3] ?? "").trim();
    if (!raw || /^(?:mailto|tel|javascript|data):/i.test(raw) || raw.startsWith("#")) continue;
    let url: URL;
    try {
      url = new URL(raw, base);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (bareHost(url.hostname) !== bareHost(base.hostname)) continue;
    url.hash = "";
    if (FILE_ENDING.test(url.pathname) && !/\.(?:php|html?)$/i.test(url.pathname)) continue;
    const key = pageKey(url);
    if (key === self) continue;
    let path = url.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      /* as it is */
    }
    const label = plain(`${path} ${(match[2] ?? "").replace(/<[^>]*>/g, " ")}`);
    const score = CONTACT_WORDS.test(label) ? 2 : ABOUT_WORDS.test(label) ? 1 : 0;
    const known = scored.get(key);
    if (!known) scored.set(key, { url: url.toString(), score });
    else if (score > known.score) known.score = score;
  }
  return [...scored.values()]
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((item) => item.url);
}

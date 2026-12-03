/**
 * Where a person came from, as one name per channel (34.3): every spelling
 * of a source in a UTM link (`ig`, `Instagram`, `insta`) and every domain a
 * channel sends people from (`l.instagram.com`, `lm.facebook.com`,
 * `google.cz`) becomes the same key, so the administration and the
 * connector count them together. The only place these rules live; the
 * tests next to it say what each one must do. Pure, no imports: the
 * middleware runs it on the first visit.
 */

/** No UTM source and no referrer from another site: typed in, a bookmark, an app. */
export const DIRECT_SOURCE = "direct";

/** Spellings of a UTM source → the channel. Keys are lower case, without spaces. */
const SOURCE_ALIASES: Record<string, string> = {
  ig: "instagram",
  insta: "instagram",
  instagram: "instagram",
  fb: "facebook",
  facebook: "facebook",
  meta: "facebook",
  messenger: "facebook",
  tiktok: "tiktok",
  tt: "tiktok",
  yt: "youtube",
  youtube: "youtube",
  li: "linkedin",
  linkedin: "linkedin",
  x: "x",
  twitter: "x",
  threads: "threads",
  google: "google",
  googleads: "google",
  adwords: "google",
  seznam: "seznam",
  sklik: "seznam",
  bing: "bing",
  duckduckgo: "duckduckgo",
  chatgpt: "chatgpt",
  openai: "chatgpt",
  perplexity: "perplexity",
  claude: "claude",
  email: "email",
  "e-mail": "email",
  mail: "email",
  newsletter: "email",
  partner: "partner",
  qr: "qr",
  print: "qr",
  podcast: "podcast",
  whatsapp: "whatsapp",
  wa: "whatsapp",
  telegram: "telegram",
  reddit: "reddit",
  pinterest: "pinterest",
};

/**
 * Domains (the registrable part, or a whole host) → the channel. A host
 * matches when it is the domain or ends with "." + it.
 */
const DOMAIN_CHANNELS: [domain: string, channel: string][] = [
  // Webmail first: their hosts sit under search engines' domains.
  ["mail.google.com", "email"],
  ["outlook.live.com", "email"],
  ["outlook.office.com", "email"],
  ["email.seznam.cz", "email"],
  ["post.cz", "email"],
  ["instagram.com", "instagram"],
  ["facebook.com", "facebook"],
  ["fb.com", "facebook"],
  ["fb.me", "facebook"],
  ["messenger.com", "facebook"],
  ["tiktok.com", "tiktok"],
  ["youtube.com", "youtube"],
  ["youtu.be", "youtube"],
  ["linkedin.com", "linkedin"],
  ["lnkd.in", "linkedin"],
  ["t.co", "x"],
  ["twitter.com", "x"],
  ["x.com", "x"],
  ["threads.net", "threads"],
  ["threads.com", "threads"],
  ["seznam.cz", "seznam"],
  ["bing.com", "bing"],
  ["duckduckgo.com", "duckduckgo"],
  ["chatgpt.com", "chatgpt"],
  ["chat.openai.com", "chatgpt"],
  ["perplexity.ai", "perplexity"],
  ["claude.ai", "claude"],
  ["whatsapp.com", "whatsapp"],
  ["wa.me", "whatsapp"],
  ["t.me", "telegram"],
  ["telegram.org", "telegram"],
  ["reddit.com", "reddit"],
  ["pinterest.com", "pinterest"],
  ["pin.it", "pinterest"],
];

/** Hosts of Google search in any country (google.com, google.cz, google.co.uk, www.google.de). */
const GOOGLE_HOST = /(^|\.)google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;

/** Subdomains that say nothing about the site (mobile, link shims, AMP). */
const NOISE_SUBDOMAIN = /^(www\d?|m|l|lm|mobile|amp|out|web)\./;

const MAX_KEY = 60;

/** A text as a key: lower case, no diacritics, only a–z, 0–9, dots, dashes and underscores. */
export function sourceSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-._]+|[-._]+$/g, "")
    .slice(0, MAX_KEY);
}

/** The host of a referrer or of a domain-like source, lower case, without the noise in front. */
export function cleanHost(value: string): string | null {
  let host = value.trim().toLowerCase();
  if (!host) return null;
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(host)) host = new URL(host).hostname;
  } catch {
    return null;
  }
  host = host.split("/")[0]!.split("?")[0]!.split(":")[0]!.replace(/\.$/, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null;
  while (NOISE_SUBDOMAIN.test(host)) host = host.replace(NOISE_SUBDOMAIN, "");
  return host.slice(0, 100);
}

/** The channel of a host: a known one, Google of any country, else the host itself. */
export function channelOfHost(host: string): string {
  for (const [domain, channel] of DOMAIN_CHANNELS) {
    if (host === domain || host.endsWith(`.${domain}`)) return channel;
  }
  if (GOOGLE_HOST.test(host)) return "google";
  return host.slice(0, MAX_KEY);
}

/** What the database accepts as a channel (waitlist.channel, signup_attribution.channel). */
export const CHANNEL_PATTERN = /^[a-z0-9][a-z0-9._-]{0,59}$/;

/**
 * The channel of a visit: the UTM source when there is one (an alias, a
 * domain written as the source, or the source itself as a key), otherwise
 * the domain of the referrer, otherwise "direct".
 */
export function normalizeSource(
  utmSource: string | null | undefined,
  referrerDomain?: string | null,
): string {
  const channel = channelOf(utmSource, referrerDomain);
  return CHANNEL_PATTERN.test(channel) ? channel : DIRECT_SOURCE;
}

function channelOf(utmSource: string | null | undefined, referrerDomain?: string | null): string {
  const raw = (utmSource ?? "").trim().toLowerCase();
  if (raw) {
    const compact = raw.replace(/\s+/g, "");
    const alias = SOURCE_ALIASES[compact];
    if (alias) return alias;
    if (compact.includes(".")) {
      const host = cleanHost(compact);
      if (host) return channelOfHost(host);
    }
    const slug = sourceSlug(raw);
    if (slug) return SOURCE_ALIASES[slug] ?? slug;
  }
  if (referrerDomain) {
    const host = cleanHost(referrerDomain);
    if (host) return channelOfHost(host);
  }
  return DIRECT_SOURCE;
}

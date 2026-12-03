import { localizedPath, type SiteLocale } from "@/lib/routes";

/**
 * Tracked links of the marketing (34.3, Administration → Marketing →
 * Links and the connector's create_tracked_link): a channel, a campaign and
 * a content become a link with UTM parameters and a short link
 * `<site>/x/<code>` that counts clicks and adds the same parameters on the
 * way. `utm_id` carries the link's code, so a visit is counted to exactly
 * this link. Pure.
 */

/** The channels offered (the database checks the same list in tracked_links.channel). */
export const TRACKED_CHANNEL_KEYS = [
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "linkedin",
  "x",
  "email",
  "partner",
  "podcast",
  "qr",
  "ads",
  "other",
] as const;
export type TrackedChannel = (typeof TRACKED_CHANNEL_KEYS)[number];

/** Each channel's utm_source and utm_medium. */
export const TRACKED_CHANNELS: Record<TrackedChannel, { source: string; medium: string }> = {
  instagram: { source: "instagram", medium: "social" },
  facebook: { source: "facebook", medium: "social" },
  tiktok: { source: "tiktok", medium: "social" },
  youtube: { source: "youtube", medium: "video" },
  linkedin: { source: "linkedin", medium: "social" },
  x: { source: "x", medium: "social" },
  email: { source: "email", medium: "email" },
  partner: { source: "partner", medium: "referral" },
  podcast: { source: "podcast", medium: "audio" },
  qr: { source: "qr", medium: "offline" },
  ads: { source: "ads", medium: "cpc" },
  other: { source: "other", medium: "other" },
};

export function isTrackedChannel(value: unknown): value is TrackedChannel {
  return typeof value === "string" && (TRACKED_CHANNEL_KEYS as readonly string[]).includes(value);
}

/** Where a link leads: a page of the website in a language. */
export const LINK_TARGETS = ["home", "pricing", "register"] as const;
export type LinkTarget = (typeof LINK_TARGETS)[number];

export function targetPath(target: LinkTarget, locale: SiteLocale): string {
  return localizedPath(target, locale);
}

/** The paths a link may lead to (the database checks the same shape). */
export const LINK_TARGET_PATHS: readonly string[] = LINK_TARGETS.flatMap((target) =>
  (["cs", "en"] as const).map((locale) => targetPath(target, locale)),
);

/** A campaign or a content as a key: lower case, no diacritics, a–z, 0–9, dashes and underscores. */
export const LINK_SLUG = /^[a-z0-9][a-z0-9_-]{0,59}$/;

export function linkSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s.]+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 60);
}

/** The short code of a link: 6 characters without look-alikes. */
export const SHORT_CODE = /^[a-z0-9]{4,12}$/;

export type TrackedLinkInput = {
  channel: TrackedChannel;
  campaign: string;
  content: string | null;
  target: string;
};

/** The link's UTM parameters, in the order people read them. */
export function utmParams(link: {
  channel: TrackedChannel;
  campaign: string;
  content: string | null;
  code: string;
}): URLSearchParams {
  const { source, medium } = TRACKED_CHANNELS[link.channel];
  const params = new URLSearchParams();
  params.set("utm_source", source);
  params.set("utm_medium", medium);
  params.set("utm_campaign", link.campaign);
  if (link.content) params.set("utm_content", link.content);
  params.set("utm_id", link.code);
  return params;
}

/** The whole link with UTM, to paste where a short one is not needed. */
export function fullLink(
  origin: string,
  link: { channel: TrackedChannel; campaign: string; content: string | null; code: string; target: string },
): string {
  return `${origin}${link.target}?${utmParams(link).toString()}`;
}

/** The short link that counts the click. */
export function shortLink(origin: string, code: string): string {
  return `${origin}/x/${code}`;
}

/** Share of a step of the funnel, 0–1; null when there was nothing before it. */
export function conversion(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

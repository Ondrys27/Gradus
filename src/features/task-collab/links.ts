/**
 * Links of a task (34.2): only https, with a kind read from the host so the
 * list shows the right icon. The same rule as task_link_kind() in the
 * database. Gradus never downloads what a link points at: the card shows the
 * title the person gave or the address itself.
 */

export const LINK_KINDS = [
  "google_drive",
  "google_docs",
  "youtube",
  "figma",
  "canva",
  "dropbox",
  "web",
] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export function isLinkKind(value: unknown): value is LinkKind {
  return typeof value === "string" && (LINK_KINDS as readonly string[]).includes(value);
}

function hostOf(url: string): string {
  const match = /^https:\/\/([^/:?#]+)/i.exec(url.trim());
  return (match?.[1] ?? "").toLowerCase();
}

export function linkKind(url: string): LinkKind {
  const host = hostOf(url);
  if (host === "docs.google.com") return "google_docs";
  if (host === "drive.google.com") return "google_drive";
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
    return "youtube";
  }
  if (host === "figma.com" || host.endsWith(".figma.com")) return "figma";
  if (host === "canva.com" || host.endsWith(".canva.com") || host === "canva.link") return "canva";
  if (["dropbox.com", "www.dropbox.com", "dl.dropboxusercontent.com", "db.tt"].includes(host)) {
    return "dropbox";
  }
  return "web";
}

export type NormalizedLink =
  { ok: true; url: string } | { ok: false; problem: "invalid" | "notHttps" };

/**
 * What a person typed or pasted as the address of a link: "drive.google.com/…"
 * gets https://, http:// is refused (the link would leave the person on an
 * unencrypted page), anything that is no web address is refused.
 */
export function normalizeLinkUrl(input: string): NormalizedLink {
  const value = input.trim();
  if (!value || value.length > 2000 || /\s/.test(value)) return { ok: false, problem: "invalid" };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, problem: "invalid" };
  }
  if (parsed.protocol === "http:") return { ok: false, problem: "notHttps" };
  if (parsed.protocol !== "https:") return { ok: false, problem: "invalid" };
  if (!parsed.hostname.includes(".") || parsed.username || parsed.password) {
    return { ok: false, problem: "invalid" };
  }
  return { ok: true, url: parsed.toString() };
}

/** The card's line without a title: the host and the start of the path. */
export function linkLabel(url: string, title: string | null): string {
  if (title?.trim()) return title.trim();
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const label = `${parsed.hostname.replace(/^www\./, "")}${path}`;
    return label.length > 60 ? `${label.slice(0, 59)}…` : label;
  } catch {
    return url;
  }
}

/** The one web address a pasted text is, or null (pasting an address adds a link). */
export function pastedLink(text: string): string | null {
  const value = text.trim();
  if (!/^https?:\/\/\S+$/i.test(value)) return null;
  const normalized = normalizeLinkUrl(value);
  return normalized.ok ? normalized.url : null;
}

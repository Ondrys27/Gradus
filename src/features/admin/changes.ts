import type { DeployCommit } from "./deployments";

/**
 * Operations → Changes (step 32.4): one list of who changed what, newest
 * first, each row with its source. Administrators (admin_audit, as the audit
 * showed it), deployments of the code (deployments, with their commits),
 * migrations of the database (the ones a deployment brought) and the system
 * (scheduled jobs, the AI's economy mode and pause). Grady and the MCP
 * connector change no settings of the application (their catalogs leave the
 * administration out), so they have no rows here. Pure rules; the data in
 * server/changes-data.ts.
 */

export const CHANGE_SOURCES = ["admin", "deploy", "migration", "system"] as const;
export type ChangeSource = (typeof CHANGE_SOURCES)[number];

export const CHANGES_PAGE_SIZE = 50;
/** The most rows one source reads for a page; ties at the page's end are kept together. */
export const CHANGES_SOURCE_LIMIT = 100;
/** The most rows the CSV export carries. */
export const CHANGES_EXPORT_LIMIT = 2_000;

/** Whom a row is about: an administrator, Claude Code, a commit's author, or nobody (the system). */
export type ChangeWho =
  | { kind: "admin"; userId: string }
  | { kind: "claude" }
  | { kind: "author"; name: string }
  | { kind: "system" };

export type AdminChange = {
  source: "admin";
  key: string;
  at: string;
  userId: string | null;
  kind: string;
  target: string;
  detail: unknown;
  ip: string | null;
};

export type DeployChange = {
  source: "deploy";
  key: string;
  at: string;
  version: string;
  sha: string;
  branch: string | null;
  commits: DeployCommit[];
  filesChanged: number;
  migrations: string[];
  truncated: boolean;
  repoUrl: string | null;
};

export type MigrationChange = {
  source: "migration";
  key: string;
  at: string;
  name: string;
  version: string;
  commits: DeployCommit[];
};

export type SystemChange = {
  source: "system";
  key: string;
  at: string;
  /** A scheduled job's run, or a rule of the AI budget. */
  kind: "cron" | "aiEconomy" | "aiPaused" | "aiNearLimit";
  job: string | null;
  ok: boolean | null;
  durationMs: number | null;
  processed: number | null;
};

export type ChangeItem = AdminChange | DeployChange | MigrationChange | SystemChange;

export type ChangesFilters = {
  source: ChangeSource | null;
  /** `u:<id>` an administrator, `claude` Claude Code, `a:<name>` a commit's author. */
  who: string | null;
  /** Searched in targets, commit messages, versions, migrations and job names. */
  q: string;
  /** The page starts before this moment (ISO); null = the newest. */
  before: string | null;
  /** The deployment opened above the list (`?deploy=<version>`). */
  deploy: string | null;
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^[A-Za-z0-9._-]{1,40}$/;

export function isChangeSource(value: unknown): value is ChangeSource {
  return typeof value === "string" && (CHANGE_SOURCES as readonly string[]).includes(value);
}

/** A person filter that can be valid: an administrator's id, Claude Code, or an author's name. */
export function parseWho(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value === "claude") return value;
  if (value.startsWith("u:") && UUID.test(value.slice(2))) return value.toLowerCase();
  if (value.startsWith("a:")) {
    const name = value.slice(2).replace(/[\u0000-\u001f\u007f]+/g, "").trim().slice(0, 100);
    return name ? `a:${name}` : null;
  }
  return null;
}

export function parseChangesFilters(params: Record<string, string | string[] | undefined>): ChangesFilters {
  const source = first(params.source);
  const before = first(params.before);
  const deploy = first(params.deploy);
  return {
    source: isChangeSource(source) ? source : null,
    who: parseWho(first(params.who)),
    q: (first(params.q) ?? "").replace(/[\u0000-\u001f\u007f%_\\,()]+/g, " ").trim().slice(0, 80),
    before: before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null,
    deploy: deploy && VERSION.test(deploy) ? deploy : null,
  };
}

/** The address of the list with these filters (and the shared view, `kept` without "?"). */
export function changesSearch(filters: Partial<ChangesFilters>, kept = ""): string {
  const parts = new URLSearchParams();
  if (filters.source) parts.set("source", filters.source);
  if (filters.who) parts.set("who", filters.who);
  if (filters.q) parts.set("q", filters.q);
  if (filters.deploy) parts.set("deploy", filters.deploy);
  if (filters.before) parts.set("before", filters.before);
  for (const [key, value] of new URLSearchParams(kept.replace(/^\?/, ""))) {
    if (!parts.has(key)) parts.set(key, value);
  }
  const query = parts.toString();
  return query ? `?${query}` : "";
}

/** Which sources a filter asks for: a person rules out the system; Claude and authors only commits. */
export function sourcesFor(filters: Pick<ChangesFilters, "source" | "who">): ChangeSource[] {
  const wanted = filters.source ? [filters.source] : [...CHANGE_SOURCES];
  if (!filters.who) return wanted;
  if (filters.who.startsWith("u:")) return wanted.filter((source) => source === "admin");
  return wanted.filter((source) => source === "deploy" || source === "migration");
}

/** Whether a deployment's commits match the person filter (Claude Code or an author). */
export function commitsMatchWho(commits: readonly DeployCommit[], who: string | null): boolean {
  if (!who) return true;
  if (who === "claude") return commits.some((commit) => commit.claude);
  if (who.startsWith("a:")) {
    const name = who.slice(2).toLocaleLowerCase();
    return commits.some((commit) => !commit.claude && commit.author.toLocaleLowerCase() === name);
  }
  return false;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();

/** The search in what a row says, without diacritics. */
export function matchesSearch(item: ChangeItem, q: string): boolean {
  if (!q) return true;
  const needle = fold(q);
  const haystack: string[] = (() => {
    switch (item.source) {
      case "admin":
        return [item.target, item.kind];
      case "deploy":
        return [item.version, item.sha, item.branch ?? "", ...item.migrations, ...item.commits.map((c) => `${c.subject} ${c.author}`)];
      case "migration":
        return [item.name, item.version];
      case "system":
        return [item.job ?? "", item.kind];
    }
  })();
  return haystack.some((text) => fold(text).includes(needle));
}

/** Newest first; at the same moment a stable order by key. */
export function compareChanges(a: ChangeItem, b: ChangeItem): number {
  if (a.at !== b.at) return a.at < b.at ? 1 : -1;
  return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
}

/**
 * One page of the merged list: the newest `size` rows of all sources, and
 * every row at the same moment as the page's last one (so the next page,
 * read strictly before that moment, misses nothing). `next` is that moment,
 * or null when nothing older was read.
 */
export function mergeChanges(
  lists: readonly (readonly ChangeItem[])[],
  size = CHANGES_PAGE_SIZE,
): { items: ChangeItem[]; next: string | null } {
  const all = lists.flat().sort(compareChanges);
  if (all.length <= size) return { items: all, next: null };
  let end = size;
  const last = all[size - 1]!.at;
  while (end < all.length && all[end]!.at === last) end += 1;
  return { items: all.slice(0, end), next: end < all.length ? last : null };
}

/** The person filter's options: the administrators who acted, Claude Code, and the commits' authors. */
export function whoOptions(
  admins: readonly { id: string; name: string }[],
  commits: readonly DeployCommit[],
): { value: string; label: string; kind: "admin" | "claude" | "author" }[] {
  const authors = [...new Set(commits.filter((c) => !c.claude).map((c) => c.author))].sort((a, b) =>
    a.localeCompare(b),
  );
  return [
    ...admins.map((admin) => ({ value: `u:${admin.id}`, label: admin.name, kind: "admin" as const })),
    // The page names Claude Code from the translations.
    ...(commits.some((c) => c.claude) ? [{ value: "claude", label: "", kind: "claude" as const }] : []),
    ...authors.map((name) => ({ value: `a:${name}`, label: name, kind: "author" as const })),
  ];
}

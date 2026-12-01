import { z } from "zod";

/**
 * Deployments of the code (step 32.4), without the database: what the build
 * wrote (scripts/deploy-manifest.mjs → deploy-manifest.json → next.config.ts
 * puts it into GRADUS_DEPLOY_MANIFEST), which commits Claude Code wrote, and
 * the links to commits of a repository anyone can open. The record itself is
 * in server/deployments.ts, the list in server/changes-data.ts.
 */

export const MAX_DEPLOY_COMMITS = 150;
/** How many commits the build lists when it does not know the previous deployment. */
export const FALLBACK_DEPLOY_COMMITS = 30;

export type DeployCommit = {
  sha: string;
  /** The first line of the message. */
  subject: string;
  /** The author's name as git has it. */
  author: string;
  /** Written by Claude Code: its author, or a Co-Authored-By: Claude trailer. */
  claude: boolean;
  /** Files the commit changed. */
  files: number;
};

export type DeployManifest = {
  version: string;
  sha: string;
  environment: "production" | "preview" | "development";
  branch: string | null;
  builtAt: string | null;
  baseSha: string | null;
  commits: DeployCommit[];
  filesChanged: number;
  migrations: string[];
  truncated: boolean;
  repoUrl: string | null;
};

const SHA = /^[0-9a-f]{7,40}$/;
const REPO_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const MIGRATION = /^[0-9]{14}_[a-z0-9_]{1,100}$/;

/** "Claude Opus 5.5 <noreply@anthropic.com>" in a Co-Authored-By trailer, or Claude as the author. */
export function isClaudeCommit(commit: {
  author: string;
  authorEmail?: string | null;
  coAuthors?: readonly string[];
}): boolean {
  const claude = (value: string) => /^\s*claude\b/i.test(value) || /@anthropic\.com>?\s*$/i.test(value);
  return (
    claude(commit.author) ||
    (commit.authorEmail ? /@anthropic\.com$/i.test(commit.authorEmail.trim()) : false) ||
    (commit.coAuthors ?? []).some(claude)
  );
}

/** The Co-Authored-By trailers of a commit message (any case), their values. */
export function coAuthorsOf(body: string): string[] {
  return [...body.matchAll(/^co-authored-by:\s*(.+)$/gim)].map((match) => match[1]!.trim()).slice(0, 10);
}

const rawCommit = z.object({
  sha: z.string().regex(SHA),
  subject: z.string().max(2000),
  author: z.string().max(200),
  authorEmail: z.string().max(320).nullish(),
  coAuthors: z.array(z.string().max(320)).max(20).optional(),
  files: z.number().int().min(0).max(1_000_000).optional(),
});

const rawManifest = z.object({
  sha: z.string().regex(SHA),
  environment: z.string().optional(),
  branch: z.string().max(200).nullish(),
  builtAt: z.string().max(40).nullish(),
  baseSha: z.string().regex(SHA).nullish(),
  commits: z.array(rawCommit).max(1000).optional(),
  filesChanged: z.number().int().min(0).max(1_000_000).optional(),
  migrations: z.array(z.string().max(200)).max(1000).optional(),
  truncated: z.boolean().optional(),
  repoUrl: z.string().max(300).nullish(),
});

const clip = (text: string, max: number) => {
  const line = text.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/**
 * The manifest the build wrote, checked and trimmed for the database: short
 * subjects, names without e-mails, the Claude label decided here. Null for
 * anything that is not one (a local build without git, a broken file).
 */
export function parseManifest(raw: string | null | undefined): DeployManifest | null {
  if (!raw) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = rawManifest.safeParse(json);
  if (!parsed.success) return null;
  const data = parsed.data;
  const environment =
    data.environment === "production" || data.environment === "preview" ? data.environment : "development";
  const builtAt = data.builtAt && !Number.isNaN(Date.parse(data.builtAt)) ? new Date(data.builtAt).toISOString() : null;
  const commits = (data.commits ?? []).slice(0, MAX_DEPLOY_COMMITS).map((commit) => ({
    sha: commit.sha.toLowerCase(),
    subject: clip(commit.subject, 200) || "–",
    author: clip(commit.author, 100) || "–",
    claude: isClaudeCommit(commit),
    files: commit.files ?? 0,
  }));
  const sha = data.sha.toLowerCase();
  return {
    version: sha.slice(0, 7),
    sha,
    environment,
    branch: data.branch ? clip(data.branch, 200) || null : null,
    builtAt,
    baseSha: data.baseSha ? data.baseSha.toLowerCase() : null,
    commits,
    filesChanged: data.filesChanged ?? 0,
    migrations: [...new Set((data.migrations ?? []).filter((name) => MIGRATION.test(name)))].slice(0, 200),
    truncated: Boolean(data.truncated) || (data.commits?.length ?? 0) > MAX_DEPLOY_COMMITS,
    repoUrl: data.repoUrl && REPO_URL.test(data.repoUrl) ? data.repoUrl : null,
  };
}

/** The commits as stored (deployments.commits), read back defensively. */
export function storedCommits(value: unknown): DeployCommit[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const commit = item as Partial<DeployCommit> | null;
    if (!commit || typeof commit.sha !== "string" || !SHA.test(commit.sha)) return [];
    return [
      {
        sha: commit.sha,
        subject: typeof commit.subject === "string" ? commit.subject : "–",
        author: typeof commit.author === "string" ? commit.author : "–",
        claude: commit.claude === true,
        files: typeof commit.files === "number" && commit.files >= 0 ? commit.files : 0,
      },
    ];
  });
}

/** A link to a commit, only for a repository anyone can open. */
export function commitUrl(repoUrl: string | null, sha: string): string | null {
  return repoUrl && REPO_URL.test(repoUrl) && SHA.test(sha) ? `${repoUrl}/commit/${sha}` : null;
}

/** Who made a deployment's commits, for the list: Claude Code first, then the authors by count. */
export function commitPeople(commits: readonly DeployCommit[]): { claude: number; authors: string[] } {
  const counts = new Map<string, number>();
  let claude = 0;
  for (const commit of commits) {
    if (commit.claude) claude += 1;
    else counts.set(commit.author, (counts.get(commit.author) ?? 0) + 1);
  }
  return {
    claude,
    authors: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name),
  };
}

#!/usr/bin/env node
/**
 * Runs before `next build` (package.json): writes deploy-manifest.json with
 * the commits since the previous production deployment, the files they
 * changed and the migrations they added (step 32.4). next.config.ts puts the
 * file into GRADUS_DEPLOY_MANIFEST and the first start of the new version
 * records it in `deployments` (src/features/admin/server/deployments.ts).
 *
 * On Vercel the commit and branch come from VERCEL_GIT_*; a production build
 * reads the last deployed commit from the database (service key, the build
 * has it) and lists the commits after it. The clone is shallow: when it does
 * not reach that commit, it deepens once, and otherwise the list is marked
 * incomplete. No GitHub API; the repository's page is asked only whether
 * anyone may open it (then the commits get links).
 *
 * Never fails the build: without git or the database the file says less.
 * Plain node, no dependencies: the build machine may not have bun.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "deploy-manifest.json");
const MAX_COMMITS = 150;
const FALLBACK_COMMITS = 30;
const SHA = /^[0-9a-f]{7,40}$/i;

function git(args, timeout = 15_000) {
  try {
    return execFileSync("git", args, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout,
      maxBuffer: 32 * 1024 * 1024,
    }).trim();
  } catch {
    return null;
  }
}

const hasCommit = (sha) => git(["cat-file", "-e", `${sha}^{commit}`]) !== null;

/** The commit the last production deployment ran, from the database. */
async function lastDeployedSha() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    const response = await fetch(
      `${url}/rest/v1/deployments?select=sha&environment=eq.production&order=deployed_at.desc&limit=1`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!response.ok) return null;
    const rows = await response.json();
    const sha = Array.isArray(rows) ? rows[0]?.sha : null;
    return typeof sha === "string" && SHA.test(sha) ? sha.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** The repository's page answers without signing in: a public repository. */
async function publicRepoUrl() {
  if (process.env.VERCEL_GIT_PROVIDER !== "github") return null;
  const owner = process.env.VERCEL_GIT_REPO_OWNER;
  const slug = process.env.VERCEL_GIT_REPO_SLUG;
  if (!owner || !slug || !/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(slug)) {
    return null;
  }
  const url = `https://github.com/${owner}/${slug}`;
  try {
    const response = await fetch(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(3_000) });
    return response.status === 200 ? url : null;
  } catch {
    return null;
  }
}

/** git log with the files of each commit; fields split by control characters. */
function commitsOf(range, limit) {
  const out = git(
    ["log", `-n${limit}`, "--no-color", "--name-status", "--format=%x1d%H%x1f%an%x1f%ae%x1f%s%x1f%b%x1e", ...range],
    30_000,
  );
  if (!out) return [];
  return out
    .split("\x1d")
    .filter((chunk) => chunk.trim())
    .map((chunk) => {
      const [head, tail = ""] = chunk.split("\x1e");
      const [sha = "", author = "", authorEmail = "", subject = "", body = ""] = head.split("\x1f");
      const changes = tail
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.split("\t");
          return { status: parts[0] ?? "", file: parts[parts.length - 1] ?? "" };
        })
        .filter((change) => change.file);
      // Only the trailer's name, and Anthropic's address (it marks Claude Code); nobody else's e-mail is kept.
      const coAuthors = [...body.matchAll(/^co-authored-by:\s*(.+)$/gim)]
        .map((m) => {
          const value = m[1].trim();
          return /<[^>]*@anthropic\.com>\s*$/i.test(value) ? value : value.replace(/\s*<[^>]*>\s*$/, "").trim();
        })
        .filter(Boolean)
        .slice(0, 10);
      return { sha, author, authorEmail, subject, coAuthors, changes };
    })
    .filter((commit) => SHA.test(commit.sha));
}

async function main() {
  const environment = process.env.VERCEL_ENV ?? "development";
  const sha = (process.env.VERCEL_GIT_COMMIT_SHA ?? git(["rev-parse", "HEAD"]) ?? "").toLowerCase();
  if (!SHA.test(sha)) {
    writeFileSync(OUT, "{}\n");
    return;
  }
  const branch = process.env.VERCEL_GIT_COMMIT_REF ?? git(["rev-parse", "--abbrev-ref", "HEAD"]);

  let base = environment === "production" ? await lastDeployedSha() : null;
  if (base === sha) base = null;
  let truncated = false;
  if (base && !hasCommit(base)) {
    // A shallow clone: try once to reach the previous deployment.
    git(["fetch", "--quiet", "--deepen=200"], 30_000);
    if (!hasCommit(base)) {
      truncated = true;
      base = null;
    }
  }
  const raw = base ? commitsOf([`${base}..${sha}`], MAX_COMMITS + 1) : commitsOf([sha], FALLBACK_COMMITS);
  if (!base) truncated = true;
  if (raw.length > MAX_COMMITS) truncated = true;
  const commits = raw.slice(0, MAX_COMMITS);

  const files = new Set();
  const migrations = new Set();
  for (const commit of commits) {
    for (const change of commit.changes) {
      files.add(change.file);
      const match = /^supabase\/migrations\/([0-9]{14}_[a-z0-9_]+)\.sql$/.exec(change.file);
      if (match && change.status.startsWith("A")) migrations.add(match[1]);
    }
  }

  const manifest = {
    sha,
    environment,
    branch: branch || null,
    builtAt: new Date().toISOString(),
    baseSha: base,
    truncated,
    repoUrl: environment === "development" ? null : await publicRepoUrl(),
    filesChanged: files.size,
    migrations: [...migrations].sort(),
    commits: commits.map((commit) => ({
      sha: commit.sha,
      subject: commit.subject.slice(0, 300),
      author: commit.author.slice(0, 200),
      // Only Anthropic's address matters (Claude Code as the author); nobody else's e-mail is kept.
      authorEmail: /@anthropic\.com$/i.test(commit.authorEmail) ? commit.authorEmail : null,
      coAuthors: commit.coAuthors,
      files: commit.changes.length,
    })),
  };
  writeFileSync(OUT, `${JSON.stringify(manifest)}\n`);
  console.log(
    `[deploy-manifest] ${sha.slice(0, 7)}: ${manifest.commits.length} commits, ${files.size} files, ${migrations.size} migrations${truncated ? " (incomplete)" : ""}`,
  );
}

main().catch((error) => {
  console.warn("[deploy-manifest] skipped:", error instanceof Error ? error.message : error);
  try {
    writeFileSync(OUT, "{}\n");
  } catch {
    // Nothing to do: the app records no deployment then.
  }
});

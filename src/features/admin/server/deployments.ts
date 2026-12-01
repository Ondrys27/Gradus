import "server-only";
import { APP_VERSION } from "@/lib/app-version";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseManifest, type DeployManifest } from "../deployments";

/**
 * The deployment running now, recorded once (step 32.4): on the first start
 * of a production version (instrumentation.ts) and, as a fallback, when the
 * list of changes is opened. deployment_record() ignores a version it has.
 * Only production: preview and local builds write nothing.
 */

let pending: Promise<boolean> | null = null;

/** The manifest of this build (next.config.ts inlines it), or null. */
export function currentManifest(): DeployManifest | null {
  const manifest = parseManifest(process.env.GRADUS_DEPLOY_MANIFEST);
  return manifest && manifest.version === APP_VERSION ? manifest : null;
}

async function record(): Promise<boolean> {
  if (process.env.VERCEL_ENV !== "production") return false;
  const manifest = currentManifest();
  if (!manifest || manifest.environment !== "production") return false;
  const { data, error } = await createAdminClient().rpc("deployment_record", {
    _version: manifest.version,
    _sha: manifest.sha,
    _environment: "production",
    _branch: manifest.branch ?? undefined,
    _built_at: manifest.builtAt ?? undefined,
    _base_sha: manifest.baseSha ?? undefined,
    _commits: manifest.commits,
    _files_changed: manifest.filesChanged,
    _migrations: manifest.migrations,
    _truncated: manifest.truncated,
    _repo_url: manifest.repoUrl ?? undefined,
  });
  if (error) throw new Error(`deployment_record: ${error.message}`);
  return data === true;
}

/** Once per server process; a failure is only logged (the next process tries again). */
export function recordDeploymentOnce(): Promise<boolean> {
  pending ??= record().catch((error: unknown) => {
    console.error("[deployments] recording failed", error instanceof Error ? error.message : error);
    pending = null;
    return false;
  });
  return pending;
}

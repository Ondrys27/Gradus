import "server-only";
import { shiftDay, METRICS_TIMEZONE } from "@/lib/analytics/metrics";
import { zonedWallClockToInstant } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CHANGES_PAGE_SIZE,
  CHANGES_SOURCE_LIMIT,
  commitsMatchWho,
  matchesSearch,
  mergeChanges,
  sourcesFor,
  type AdminChange,
  type ChangeItem,
  type ChangesFilters,
  type DeployChange,
  type MigrationChange,
  type SystemChange,
} from "../changes";
import { storedCommits } from "../deployments";
import type { AdminQuery } from "./metrics-data";
import { recordDeploymentOnce } from "./deployments";

/**
 * Operations → Changes (step 32.4): every source read for the period of the
 * top bar, strictly before the page's cursor, then merged in changes.ts.
 * Admin client after the admin guard; technical data only (targets, jobs,
 * versions, commit subjects and authors of the repository).
 */

/** The period of the bar as instants: from the first day's midnight to after the last, in the metrics' zone. */
export function periodBounds(q: Pick<AdminQuery, "range">): { start: string; end: string } {
  return {
    start: zonedWallClockToInstant(q.range.from, "00:00", METRICS_TIMEZONE).toISOString(),
    end: zonedWallClockToInstant(shiftDay(q.range.to, 1), "00:00", METRICS_TIMEZONE).toISOString(),
  };
}

type Bounds = { start: string; end: string; before: string | null };

const upper = (bounds: Bounds) =>
  bounds.before && bounds.before < bounds.end ? bounds.before : bounds.end;

async function adminRows(bounds: Bounds, filters: ChangesFilters): Promise<AdminChange[]> {
  let query = createAdminClient()
    .from("admin_audit")
    .select("id, created_at, user_id, kind, target, detail, ip_hash")
    .gte("created_at", bounds.start)
    .lt("created_at", upper(bounds))
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(CHANGES_SOURCE_LIMIT);
  if (filters.who?.startsWith("u:")) query = query.eq("user_id", filters.who.slice(2));
  if (filters.q) query = query.ilike("target", `%${filters.q}%`);
  const { data, error } = await query;
  if (error) throw new Error(`admin_audit: ${error.message}`);
  return (data ?? []).map((row) => ({
    source: "admin",
    key: `admin:${String(row.id).padStart(12, "0")}`,
    at: new Date(row.created_at).toISOString(),
    userId: row.user_id,
    kind: row.kind,
    target: row.target,
    detail: row.detail,
    ip: row.ip_hash,
  }));
}

type DeploymentRow = {
  id: string;
  version: string;
  sha: string;
  branch: string | null;
  deployed_at: string;
  commits: unknown;
  files_changed: number;
  migrations: string[];
  truncated: boolean;
  repo_url: string | null;
};

const DEPLOY_COLUMNS = "id, version, sha, branch, deployed_at, commits, files_changed, migrations, truncated, repo_url";

function deployChange(row: DeploymentRow): DeployChange {
  return {
    source: "deploy",
    key: `deploy:${row.deployed_at}:${row.version}`,
    at: new Date(row.deployed_at).toISOString(),
    version: row.version,
    sha: row.sha,
    branch: row.branch,
    commits: storedCommits(row.commits),
    filesChanged: row.files_changed,
    migrations: row.migrations ?? [],
    truncated: row.truncated,
    repoUrl: row.repo_url,
  };
}

async function deployRows(bounds: Bounds): Promise<DeployChange[]> {
  const { data, error } = await createAdminClient()
    .from("deployments")
    .select(DEPLOY_COLUMNS)
    .eq("environment", "production")
    .gte("deployed_at", bounds.start)
    .lt("deployed_at", upper(bounds))
    .order("deployed_at", { ascending: false })
    .limit(CHANGES_SOURCE_LIMIT);
  if (error) throw new Error(`deployments: ${error.message}`);
  return (data ?? []).map(deployChange);
}

/** One deployment by its version, for `?deploy=` and the error log's links. */
export async function loadDeployment(version: string): Promise<DeployChange | null> {
  const { data, error } = await createAdminClient()
    .from("deployments")
    .select(DEPLOY_COLUMNS)
    .eq("version", version)
    .maybeSingle();
  if (error) throw new Error(`deployments: ${error.message}`);
  return data ? deployChange(data) : null;
}

/** The deployments of these versions (the error log's "After deployment" column). */
export async function loadDeploymentsByVersion(versions: readonly string[]): Promise<Map<string, DeployChange>> {
  const unique = [...new Set(versions.filter(Boolean))].slice(0, 200);
  if (!unique.length) return new Map();
  const { data, error } = await createAdminClient()
    .from("deployments")
    .select(DEPLOY_COLUMNS)
    .in("version", unique);
  if (error) throw new Error(`deployments: ${error.message}`);
  return new Map((data ?? []).map((row) => [row.version, deployChange(row)]));
}

function migrationRows(deploys: readonly DeployChange[]): MigrationChange[] {
  return deploys.flatMap((deploy) =>
    deploy.migrations.map((name) => ({
      source: "migration" as const,
      key: `migration:${deploy.at}:${name}`,
      at: deploy.at,
      name,
      version: deploy.version,
      commits: deploy.commits,
    })),
  );
}

async function systemRows(bounds: Bounds, filters: ChangesFilters): Promise<SystemChange[]> {
  const admin = createAdminClient();
  let cron = admin
    .from("analytics_events")
    .select("id, created_at, props")
    .eq("event", "cron_run")
    .gte("created_at", bounds.start)
    .lt("created_at", upper(bounds))
    .order("created_at", { ascending: false })
    .limit(CHANGES_SOURCE_LIMIT);
  if (filters.q) cron = cron.ilike("props->>job", `%${filters.q}%`);
  const [runs, alerts] = await Promise.all([
    cron,
    admin
      .from("jarvis_budget_alerts")
      .select("day, kind, created_at")
      .gte("created_at", bounds.start)
      .lt("created_at", upper(bounds))
      .order("created_at", { ascending: false })
      .limit(CHANGES_SOURCE_LIMIT),
  ]);
  if (runs.error) throw new Error(`cron runs: ${runs.error.message}`);
  if (alerts.error) throw new Error(`jarvis_budget_alerts: ${alerts.error.message}`);
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const cronRows: SystemChange[] = (runs.data ?? []).map((row) => {
    const props = (row.props ?? {}) as Record<string, unknown>;
    return {
      source: "system",
      key: `system:cron:${row.created_at}:${row.id}`,
      at: new Date(row.created_at).toISOString(),
      kind: "cron",
      job: typeof props.job === "string" ? props.job : null,
      ok: typeof props.ok === "boolean" ? props.ok : null,
      durationMs: number(props.duration_ms),
      processed: number(props.processed),
    };
  });
  const KIND = { economy: "aiEconomy", paused: "aiPaused", near_limit: "aiNearLimit" } as const;
  const alertRows: SystemChange[] = (alerts.data ?? []).flatMap((row) => {
    const kind = KIND[row.kind as keyof typeof KIND];
    if (!kind) return [];
    return [
      {
        source: "system" as const,
        key: `system:ai:${row.created_at}:${row.kind}`,
        at: new Date(row.created_at).toISOString(),
        kind,
        job: null,
        ok: null,
        durationMs: null,
        processed: null,
      },
    ];
  });
  return [...cronRows, ...alertRows];
}

/**
 * One page of the changes, newest first, with the cursor of the next one.
 * Records the running deployment first, in case its first start could not.
 */
export async function loadChanges(
  q: Pick<AdminQuery, "range">,
  filters: ChangesFilters,
  size = CHANGES_PAGE_SIZE,
): Promise<{ items: ChangeItem[]; next: string | null }> {
  await recordDeploymentOnce();
  const bounds: Bounds = { ...periodBounds(q), before: filters.before };
  if (bounds.start >= upper(bounds)) return { items: [], next: null };
  const sources = sourcesFor(filters);
  const wantsDeploys = sources.includes("deploy") || sources.includes("migration");
  const [admins, deploys, system] = await Promise.all([
    sources.includes("admin") ? adminRows(bounds, filters) : Promise.resolve([]),
    wantsDeploys ? deployRows(bounds) : Promise.resolve([]),
    sources.includes("system") ? systemRows(bounds, filters) : Promise.resolve([]),
  ]);
  const ofPerson = deploys.filter((deploy) => commitsMatchWho(deploy.commits, filters.who));
  const lists: ChangeItem[][] = [
    admins,
    sources.includes("deploy") ? ofPerson : [],
    sources.includes("migration") ? migrationRows(ofPerson) : [],
    system,
  ].map((list) => list.filter((item) => matchesSearch(item, filters.q)));
  return mergeChanges(lists, size);
}

/** How many error groups each version brought (first seen outside development). */
export async function newErrorsByVersion(versions: readonly string[]): Promise<Map<string, number>> {
  const unique = [...new Set(versions.filter(Boolean))].slice(0, 200);
  if (!unique.length) return new Map();
  const { data, error } = await createAdminClient().rpc("admin_deployment_new_errors", { _versions: unique });
  if (error) throw new Error(`admin_deployment_new_errors: ${error.message}`);
  return new Map((data ?? []).map((row) => [row.version, row.groups]));
}

/** Which migrations the database has run (null = cannot tell). */
export async function appliedMigrations(names: readonly string[]): Promise<Map<string, boolean | null>> {
  const unique = [...new Set(names)].slice(0, 400);
  if (!unique.length) return new Map();
  const { data, error } = await createAdminClient().rpc("admin_applied_migrations", { _names: unique });
  if (error) throw new Error(`admin_applied_migrations: ${error.message}`);
  return new Map((data ?? []).map((row) => [row.name, row.applied ?? null]));
}

/** The administrators who acted in the period, for the person filter. */
export async function auditActors(q: Pick<AdminQuery, "range">): Promise<string[]> {
  const { start, end } = periodBounds(q);
  const { data, error } = await createAdminClient()
    .from("admin_audit")
    .select("user_id")
    .gte("created_at", start)
    .lt("created_at", end)
    .not("user_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`admin_audit actors: ${error.message}`);
  return [...new Set((data ?? []).map((row) => row.user_id as string))];
}

/** The commits of the period's deployments, for the person filter. */
export async function periodCommits(q: Pick<AdminQuery, "range">) {
  const deploys = await deployRows({ ...periodBounds(q), before: null });
  return deploys.flatMap((deploy) => deploy.commits);
}

import "server-only";
import { exchangeRateHealth } from "@/features/currency/server/rates";
import { createAdminClient } from "@/lib/supabase/admin";
import { envHealth } from "../env-health";
import {
  envIssues,
  planIssueReports,
  type HealthIssue,
  type IssuePlan,
  type StoredIssue,
} from "../health-issues";
import { cronRuns } from "./page-data";
import type { AdminQuery } from "./metrics-data";

/**
 * The problems of System health as a list (36.8), for the daily summary and
 * the System health page. What is remembered about them (since when, what was
 * reported, what is snoozed) is admin_health_issues, server only.
 */

const STALE_JOB_MS = 26 * 3_600_000;

export async function collectHealthIssues(q: AdminQuery): Promise<HealthIssue[]> {
  const admin = createAdminClient();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const [jobs, rates, failedMails, waitingAlerts, webhook] = await Promise.all([
    cronRuns(q),
    exchangeRateHealth(),
    admin
      .from("error_alert_sends")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed")
      .gte("created_at", dayAgo),
    admin
      .from("billing_alerts")
      .select("id", { count: "exact", head: true })
      .is("notified_at", null)
      .lt("created_at", dayAgo),
    admin
      .from("stripe_events")
      .select("id", { count: "exact", head: true })
      .in("outcome", ["error", "rejected"])
      .gte("received_at", dayAgo),
  ]);
  for (const result of [failedMails, waitingAlerts, webhook]) {
    if (result.error) throw new Error(`health issues: ${result.error.message}`);
  }
  const issues: HealthIssue[] = envIssues(envHealth(process.env));
  for (const job of jobs) {
    if (job.lastOk === false) {
      issues.push({ id: `cron:${job.job}`, area: "cron", status: "bad", name: job.job });
    } else if (job.lastRunAt !== null && Date.now() - Date.parse(job.lastRunAt) > STALE_JOB_MS) {
      issues.push({ id: `cron:${job.job}`, area: "cron", status: "warn", name: job.job });
    }
  }
  if ((failedMails.count ?? 0) + (waitingAlerts.count ?? 0) > 0) {
    issues.push({ id: "email", area: "email", status: "warn", name: "email" });
  }
  if ((webhook.count ?? 0) > 0) {
    issues.push({ id: "stripe", area: "stripe", status: "bad", name: "stripe" });
  }
  if (rates.stale.length + rates.sources.filter((source) => source.lastError).length > 0) {
    issues.push({ id: "rates", area: "rates", status: "warn", name: "rates" });
  }
  return issues;
}

/** The remembered problems; empty (and logged) when the table is not there yet. */
export async function loadStoredIssues(): Promise<StoredIssue[]> {
  const { data, error } = await createAdminClient()
    .from("admin_health_issues")
    .select("id, first_seen_at, last_reported_at, snoozed_until");
  if (error) {
    console.error("[admin] health issues read failed", error.message);
    return [];
  }
  return data ?? [];
}

/**
 * What to say today about the problems; unless `readOnly`, new ones are
 * remembered and fixed ones forgotten (the "reported" mark comes after the
 * e-mails went, markIssuesReported).
 */
export async function trackHealthIssues(
  issues: HealthIssue[],
  options: { nowMs?: number; readOnly?: boolean } = {},
): Promise<IssuePlan> {
  const nowMs = options.nowMs ?? Date.now();
  const plan = planIssueReports(issues, await loadStoredIssues(), nowMs);
  if (options.readOnly) return plan;
  const admin = createAdminClient();
  if (plan.fresh.length) {
    const { error } = await admin
      .from("admin_health_issues")
      .upsert(
        plan.fresh.map((id) => ({ id, first_seen_at: new Date(nowMs).toISOString() })),
        { onConflict: "id", ignoreDuplicates: true },
      );
    if (error) console.error("[admin] health issues write failed", error.message);
  }
  if (plan.resolved.length) {
    const { error } = await admin.from("admin_health_issues").delete().in("id", plan.resolved);
    if (error) console.error("[admin] health issues cleanup failed", error.message);
  }
  return plan;
}

export async function markIssuesReported(ids: string[], nowMs: number = Date.now()): Promise<void> {
  if (!ids.length) return;
  const { error } = await createAdminClient()
    .from("admin_health_issues")
    .update({ last_reported_at: new Date(nowMs).toISOString() })
    .in("id", ids);
  if (error) console.error("[admin] health issues mark failed", error.message);
}

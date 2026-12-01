import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { HOST_GAP_MS, findEmailsOnSite, type SiteDeps, type SiteLookup } from "./find-on-site";

/**
 * Working off the queue of e-mail lookups (31.3) with the admin client: from
 * the contact list (only the jobs of the open company, a round of a few
 * sites) and from the daily cron (everyone, until its time is up). Each job
 * is one website; a job that throws goes back to the queue (three attempts),
 * so one bad domain never stops the others. The address is written only to
 * a contact that still has none, in the job's company, and never to a
 * company in read-only mode.
 */

type Admin = SupabaseClient<Database>;
type Job = Database["public"]["Tables"]["contact_email_lookups"]["Row"];

/** Sites asked at the same time (always different hosts, the claim sees to it). */
export const LOOKUP_CONCURRENCY = 6;
/** The longest one job may keep starting requests. */
export const JOB_BUDGET_MS = 25_000;

export type ProcessSummary = {
  claimed: number;
  found: number;
  none: number;
  failed: number;
  skipped: number;
  retried: number;
};

export type ProcessOptions = {
  /** One company (the list) or everyone (cron, null). */
  space: string | null;
  /** Stop claiming new jobs after this many ms. Zero = one round. */
  budgetMs: number;
  allowLoopback?: boolean;
  /** For tests: the website lookup. */
  lookup?: (website: string, deps: SiteDeps) => Promise<SiteLookup>;
};

const MAX_ATTEMPTS = 3;

async function finishJob(
  admin: Admin,
  job: Job,
  patch: {
    status: "found" | "none" | "failed" | "skipped";
    reason?: string | null;
    found?: number;
  },
) {
  const { error } = await admin
    .from("contact_email_lookups")
    .update({
      status: patch.status,
      reason: patch.reason ?? null,
      found: patch.found ?? 0,
      finished_at: new Date().toISOString(),
    })
    .eq("id", job.id)
    .eq("user_id", job.user_id);
  if (error) console.error("contact-emails: job update failed", error.code);
  // The host waits its second before the next job may ask it.
  await admin
    .from("contact_email_hosts")
    .upsert({ host: job.host, next_at: new Date(Date.now() + HOST_GAP_MS).toISOString() });
}

async function runJob(
  admin: Admin,
  job: Job,
  options: ProcessOptions,
  readOnly: (space: string) => Promise<boolean>,
): Promise<keyof Omit<ProcessSummary, "claimed">> {
  try {
    if (await readOnly(job.user_id)) {
      await finishJob(admin, job, { status: "skipped", reason: "read_only" });
      return "skipped";
    }
    const { data: contact, error } = await admin
      .from("contacts")
      .select("id, email, website, deleted_at")
      .eq("id", job.contact_id)
      .eq("user_id", job.user_id)
      .maybeSingle();
    if (error) throw error;
    if (!contact || contact.deleted_at) {
      await finishJob(admin, job, { status: "skipped", reason: "gone" });
      return "skipped";
    }
    if (contact.email?.trim()) {
      await finishJob(admin, job, { status: "skipped", reason: "has_email" });
      return "skipped";
    }

    const lookup = options.lookup ?? findEmailsOnSite;
    const result = await lookup(contact.website?.trim() || job.website, {
      allowLoopback: options.allowLoopback,
      deadline: Date.now() + JOB_BUDGET_MS,
    });

    if (result.status !== "found") {
      await finishJob(admin, job, { status: result.status, reason: result.reason });
      return result.status;
    }
    // Only into a contact that still has no address (somebody may have typed one meanwhile).
    const { data: written, error: writeError } = await admin
      .from("contacts")
      .update({
        email: result.primary,
        email_source: "web",
        email_source_url: result.sourceUrl.slice(0, 2000),
        email_confidence: result.confidence,
        email_extra: result.extras,
      })
      .eq("id", job.contact_id)
      .eq("user_id", job.user_id)
      .is("deleted_at", null)
      .or("email.is.null,email.eq.")
      .select("id");
    if (writeError) throw writeError;
    if (!written?.length) {
      await finishJob(admin, job, { status: "skipped", reason: "has_email" });
      return "skipped";
    }
    await finishJob(admin, job, {
      status: "found",
      found: Math.min(1 + result.extras.length, 10),
    });
    return "found";
  } catch (error) {
    console.error(
      "contact-emails: job failed",
      error instanceof Error ? error.name : "unknown",
      (error as { code?: string } | null)?.code ?? "",
    );
    if (job.attempts >= MAX_ATTEMPTS) {
      await finishJob(admin, job, { status: "failed", reason: "error" });
      return "failed";
    }
    // Back to the queue for another try.
    await admin
      .from("contact_email_lookups")
      .update({ status: "queued", started_at: null })
      .eq("id", job.id)
      .eq("user_id", job.user_id);
    return "retried";
  }
}

/** Claims and works off jobs until the budget is spent or nothing is waiting. */
export async function processEmailLookups(
  admin: Admin,
  options: ProcessOptions,
): Promise<ProcessSummary> {
  const summary: ProcessSummary = {
    claimed: 0,
    found: 0,
    none: 0,
    failed: 0,
    skipped: 0,
    retried: 0,
  };
  const started = Date.now();
  const readOnlyCache = new Map<string, Promise<boolean>>();
  const readOnly = (space: string) => {
    let known = readOnlyCache.get(space);
    if (!known) {
      known = Promise.resolve(admin.rpc("workspace_read_only", { _owner: space })).then(
        ({ data, error }) => {
          if (error) throw error;
          return data === true;
        },
      );
      readOnlyCache.set(space, known);
    }
    return known;
  };

  for (;;) {
    const { data: jobs, error } = await admin.rpc("contact_email_lookups_claim", {
      _space: options.space ?? undefined,
      _limit: LOOKUP_CONCURRENCY,
    });
    if (error) throw error;
    if (!jobs?.length) break;
    summary.claimed += jobs.length;
    const outcomes = await Promise.all(jobs.map((job) => runJob(admin, job, options, readOnly)));
    for (const outcome of outcomes) summary[outcome] += 1;
    // Another round only while a whole one still fits in the budget.
    if (Date.now() - started + JOB_BUDGET_MS > options.budgetMs) break;
  }
  return summary;
}

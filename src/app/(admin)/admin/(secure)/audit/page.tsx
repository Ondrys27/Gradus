import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BotIcon, GitCommitHorizontalIcon } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import type { Tone } from "@/components/ui/tone";
import { ADMIN_PATH } from "@/features/admin/access";
import { describeAuditDetail, auditDetailUser } from "@/features/admin/audit-detail";
import {
  CHANGE_SOURCES,
  changesSearch,
  parseChangesFilters,
  whoOptions,
  type ChangeItem,
  type ChangesFilters,
  type DeployChange,
} from "@/features/admin/changes";
import { commitPeople, commitUrl, type DeployCommit } from "@/features/admin/deployments";
import { ADMIN_FORMAT_SETTINGS } from "@/features/admin/format-metric";
import { mayExport } from "@/features/admin/roles";
import { logAdminAction } from "@/features/admin/server/audit";
import {
  appliedMigrations,
  auditActors,
  loadChanges,
  loadDeployment,
  newErrorsByVersion,
  periodCommits,
} from "@/features/admin/server/changes-data";
import { requireAdmin } from "@/features/admin/server/guard";
import { adminQuery, safe, type AdminQuery } from "@/features/admin/server/metrics-data";
import { peopleNamer } from "@/features/admin/server/people";
import { AdminPageHeader, Show } from "@/features/admin/ui/admin-page";
import { AdminViewLink } from "@/features/admin/ui/admin-view";
import { AuditExportButton } from "@/features/admin/ui/audit-export-button";
import { AdminCard, AdminEmpty, CardSkeleton } from "@/features/admin/ui/blocks";
import { ServerTable } from "@/features/admin/ui/server-table";
import { parseAdminView, viewQuery } from "@/features/admin/view-state";
import { formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.audit");
  return { title: t("title") };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PATH = `${ADMIN_PATH}/audit`;
const when = (iso: string | null) => (iso ? formatDateTime(new Date(iso), ADMIN_FORMAT_SETTINGS) : "–");
const count = (value: number) => formatNumber(value, {}, ADMIN_FORMAT_SETTINGS);

const SOURCE_TONE: Record<ChangeItem["source"], Tone> = {
  admin: "violet",
  deploy: "teal",
  migration: "gold",
  system: "neutral",
};

const selectClass =
  "h-11 rounded-lg border border-line bg-canvas px-2 text-sm text-ink outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-9";

/**
 * Operations → Changes (step 32.4, the audit before): who changed what,
 * newest first, from four sources: administrators, deployments of the code
 * with their commits (Claude Code labelled), migrations of the database and
 * the system (scheduled jobs, the AI budget's rules). Filters by source,
 * person, the period of the top bar and a search; the export carries the
 * same rows. A deployment opens above the list with `?deploy=`.
 */
export default async function AdminChangesPage({ searchParams }: Props) {
  const context = await requireAdmin();
  await logAdminAction(context, "view", "audit");
  const params = await searchParams;
  const q = adminQuery(params, "audit");
  const kept = viewQuery(parseAdminView(params));
  const filters = parseChangesFilters(params);

  return (
    <>
      <AdminPageHeader section="audit" q={q} />
      <div className="flex flex-col gap-4">
        <Suspense fallback={<CardSkeleton height={96} />}>
          <Filters q={q} filters={filters} kept={kept} />
        </Suspense>
        {filters.deploy && (
          <Suspense fallback={<CardSkeleton height={260} />}>
            <DeploymentPanel version={filters.deploy} kept={kept} />
          </Suspense>
        )}
        <Suspense fallback={<CardSkeleton height={480} />}>
          <ChangeList q={q} filters={filters} kept={kept} />
        </Suspense>
        {mayExport(context, "changes") && (
          <ExportFooter filters={filters} kept={kept} fullAudit={mayExport(context, "audit")} />
        )}
      </div>
    </>
  );
}

/** A plain GET form: source, person, search; the period is the top bar's. */
async function Filters({ q, filters, kept }: { q: AdminQuery; filters: ChangesFilters; kept: string }) {
  const [t, actors, commits] = await Promise.all([
    getTranslations("admin.audit"),
    auditActors(q).catch(() => [] as string[]),
    periodCommits(q).catch(() => [] as DeployCommit[]),
  ]);
  const nameOf = await peopleNamer(actors);
  const options = whoOptions(
    actors.map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name)),
    commits,
  );
  // A person from the address that the period no longer lists stays selectable.
  if (filters.who && !options.some((option) => option.value === filters.who)) {
    options.push({ value: filters.who, label: filters.who.slice(2), kind: "author" });
  }
  const hidden = [...new URLSearchParams(kept.replace(/^\?/, ""))];
  return (
    <form
      method="get"
      action={PATH}
      id="changes-search"
      className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4"
    >
      {hidden.map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        {t("filters.source")}
        <select name="source" defaultValue={filters.source ?? ""} className={selectClass}>
          <option value="">{t("filters.anySource")}</option>
          {CHANGE_SOURCES.map((source) => (
            <option key={source} value={source}>
              {t(`source.${source}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        {t("filters.who")}
        <select name="who" defaultValue={filters.who ?? ""} className={selectClass}>
          <option value="">{t("filters.anyone")}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.kind === "claude" ? t("claude") : option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-ink-muted">
        {t("filters.search")}
        <input
          type="search"
          name="q"
          defaultValue={filters.q}
          placeholder={t("filters.searchPlaceholder")}
          autoComplete="off"
          data-admin-search
          className="h-11 rounded-lg border border-line bg-canvas px-3 text-sm text-ink outline-none placeholder:text-ink-muted focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-9"
        />
      </label>
      <button
        type="submit"
        className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 mouse:h-10"
      >
        {t("filters.submit")}
      </button>
      {(filters.source || filters.who || filters.q) && (
        <Link
          href={`${PATH}${kept}`}
          prefetch={false}
          className="flex h-11 items-center text-sm text-ink-soft underline-offset-4 hover:underline mouse:h-9"
        >
          {t("filters.clear")}
        </Link>
      )}
    </form>
  );
}

/** Who made a deployment's commits: Claude Code with a count, then the authors' names. */
async function CommitPeople({ commits }: { commits: readonly DeployCommit[] }) {
  const t = await getTranslations("admin.audit");
  const people = commitPeople(commits);
  return (
    <span className="flex flex-wrap items-center gap-1">
      {people.claude > 0 && (
        <StatusPill tone="violet">
          <BotIcon aria-hidden />
          {t("claudeCount", { count: people.claude })}
        </StatusPill>
      )}
      {people.authors.slice(0, 3).map((name) => (
        <span key={name} className="text-ink">
          {name}
        </span>
      ))}
      {people.authors.length > 3 && (
        <span className="text-xs text-ink-muted">{t("moreAuthors", { count: people.authors.length - 3 })}</span>
      )}
      {commits.length === 0 && <span className="text-ink-muted">–</span>}
    </span>
  );
}

/** The commits of a deployment, newest first, each with its author or the Claude Code label. */
async function CommitList({ deploy }: { deploy: DeployChange }) {
  const t = await getTranslations("admin.audit");
  if (!deploy.commits.length) return <p className="text-sm text-ink-muted">{t("deploy.noCommits")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line" data-testid="deploy-commits">
      {deploy.commits.map((commit) => {
        const url = commitUrl(deploy.repoUrl, commit.sha);
        return (
          <li key={commit.sha} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <GitCommitHorizontalIcon aria-hidden className="size-4 shrink-0 text-ink-muted" />
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="font-mono text-xs text-violet underline-offset-4 hover:underline"
                >
                  {commit.sha.slice(0, 7)}
                </a>
              ) : (
                <span className="font-mono text-xs text-ink-soft">{commit.sha.slice(0, 7)}</span>
              )}
              <span className="min-w-0 text-ink [overflow-wrap:anywhere]">{commit.subject}</span>
            </span>
            <span className="flex items-center gap-2 text-xs text-ink-muted">
              {commit.claude ? (
                <StatusPill tone="violet">
                  <BotIcon aria-hidden />
                  {t("claude")}
                </StatusPill>
              ) : (
                <span className="text-ink-soft">{commit.author}</span>
              )}
              {t("deploy.files", { count: commit.files })}
            </span>
          </li>
        );
      })}
      {deploy.truncated && <li className="px-3 py-2 text-xs text-ink-muted">{t("deploy.truncated")}</li>}
    </ul>
  );
}

/** One deployment opened above the list: its commits, migrations and the errors it brought. */
async function DeploymentPanel({ version, kept }: { version: string; kept: string }) {
  const [loaded, t] = await Promise.all([
    safe("deployment", async () => {
      const deploy = await loadDeployment(version);
      if (!deploy) return null;
      const [errors, applied] = await Promise.all([
        newErrorsByVersion([deploy.version]),
        appliedMigrations(deploy.migrations),
      ]);
      return { deploy, errors: errors.get(deploy.version) ?? 0, applied };
    }),
    getTranslations("admin.audit"),
  ]);
  return (
    <Show loaded={loaded}>
      {(data) =>
        !data ? (
          <AdminCard title={t("deploy.title", { version })} wide id="deployment">
            <AdminEmpty hint={t("deploy.missing")} />
          </AdminCard>
        ) : (
          <AdminCard
            title={t("deploy.title", { version: data.deploy.version })}
            description={t("deploy.summary", {
              at: when(data.deploy.at),
              commits: data.deploy.commits.length,
              files: data.deploy.filesChanged,
            })}
            wide
            id="deployment"
          >
            <div className="flex flex-col gap-4" data-testid="deployment-panel">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <CommitPeople commits={data.deploy.commits} />
                <AdminViewLink
                  href={`${ADMIN_PATH}/chyby?first=${data.deploy.version}${kept ? `&${kept.slice(1)}` : ""}`}
                  className="text-violet underline-offset-4 hover:underline"
                >
                  {t("deploy.newErrors", { count: data.errors })}
                </AdminViewLink>
              </p>
              <CommitList deploy={data.deploy} />
              {data.deploy.migrations.length > 0 && (
                <section className="flex flex-col gap-1">
                  <h3 className="text-xs font-semibold text-ink-muted">{t("deploy.migrations")}</h3>
                  <ul className="flex flex-col gap-1 text-sm">
                    {data.deploy.migrations.map((name) => (
                      <li key={name} className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-ink">{name}</span>
                        <MigrationState applied={data.applied.get(name) ?? null} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </AdminCard>
        )
      }
    </Show>
  );
}

async function MigrationState({ applied }: { applied: boolean | null }) {
  const t = await getTranslations("admin.audit");
  if (applied === null) return null;
  return (
    <StatusPill tone={applied ? "green" : "gold"}>{t(applied ? "migration.applied" : "migration.pending")}</StatusPill>
  );
}

async function ChangeList({ q, filters, kept }: { q: AdminQuery; filters: ChangesFilters; kept: string }) {
  const [loaded, t] = await Promise.all([
    safe("changes", async () => {
      const page = await loadChanges(q, filters);
      const versions = page.items.flatMap((item) => (item.source === "deploy" ? [item.version] : []));
      const migrations = page.items.flatMap((item) => (item.source === "migration" ? [item.name] : []));
      const [errors, applied, nameOf] = await Promise.all([
        newErrorsByVersion(versions).catch(() => new Map<string, number>()),
        appliedMigrations(migrations).catch(() => new Map<string, boolean | null>()),
        peopleNamer(
          page.items.flatMap((item) =>
            item.source === "admin" ? [item.userId, auditDetailUser(item.detail)] : [],
          ),
        ),
      ]);
      return { ...page, errors, applied, nameOf };
    }),
    getTranslations("admin.audit"),
  ]);
  const href = (extra: Partial<ChangesFilters>) => `${PATH}${changesSearch({ ...filters, ...extra }, kept)}`;

  return (
    <Show loaded={loaded}>
      {({ items, next, errors, applied, nameOf }) => (
        <div className="flex flex-col gap-3" id="changes" data-testid="changes-list">
          {items.length === 0 ? (
            <AdminEmpty title={t("emptyTitle")} hint={t("emptyDescription")} />
          ) : (
            <ServerTable
              caption={t("title")}
              minWidth="56rem"
              columns={[
                { key: "time", label: t("columns.time") },
                { key: "source", label: t("columns.source") },
                { key: "who", label: t("columns.who") },
                { key: "what", label: t("columns.what") },
                { key: "detail", label: t("columns.detail") },
              ]}
              rows={items.map((item) => ({
                key: item.key,
                cells: [
                  <span key="time" className="text-ink tabular-nums whitespace-nowrap">
                    {when(item.at)}
                  </span>,
                  <StatusPill key="source" tone={SOURCE_TONE[item.source]}>
                    {t(`source.${item.source}`)}
                  </StatusPill>,
                  item.source === "admin" ? (
                    <span key="who" className="text-ink">
                      {item.userId ? nameOf(item.userId) : "–"}
                    </span>
                  ) : item.source === "system" ? (
                    <span key="who" className="text-ink-muted">
                      {t("systemWho")}
                    </span>
                  ) : (
                    <CommitPeople key="who" commits={item.commits} />
                  ),
                  <What key="what" item={item} errors={errors} applied={applied} href={href} />,
                  item.source === "admin" ? (
                    <span key="detail" className="font-mono text-xs text-ink-soft [overflow-wrap:anywhere]">
                      {describeAuditDetail(item.detail, t("emptyValue"), nameOf)}
                      {item.ip ? <span className="block text-ink-muted">{t("ip", { ip: item.ip })}</span> : null}
                    </span>
                  ) : item.source === "system" && item.kind === "cron" ? (
                    <span key="detail" className="text-xs text-ink-soft tabular-nums">
                      {[
                        item.durationMs !== null ? t("systemRow.duration", { ms: count(item.durationMs) }) : null,
                        item.processed !== null ? t("systemRow.processed", { count: item.processed }) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  ) : (
                    <span key="detail" />
                  ),
                ],
              }))}
            />
          )}
          <nav aria-label={t("pagination")} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            {filters.before ? (
              <AdminViewLink href={href({ before: null })} className="flex h-11 min-w-11 items-center text-violet underline-offset-4 hover:underline mouse:h-9">
                {t("newest")}
              </AdminViewLink>
            ) : (
              <span />
            )}
            {next && (
              <AdminViewLink
                href={href({ before: next })}
                className="flex h-11 min-w-11 items-center justify-end text-violet underline-offset-4 hover:underline mouse:h-9"
                data-testid="changes-older"
              >
                {t("older")}
              </AdminViewLink>
            )}
          </nav>
        </div>
      )}
    </Show>
  );
}

/** What happened, by source. */
async function What({
  item,
  errors,
  applied,
  href,
}: {
  item: ChangeItem;
  errors: Map<string, number>;
  applied: Map<string, boolean | null>;
  href: (extra: Partial<ChangesFilters>) => string;
}) {
  const t = await getTranslations("admin.audit");
  switch (item.source) {
    case "admin":
      return (
        <span className="flex flex-col">
          <span className="text-ink">{t(`kinds.${item.kind}`)}</span>
          <span className="font-mono text-xs text-ink-soft">{item.target}</span>
        </span>
      );
    case "deploy": {
      const fresh = errors.get(item.version) ?? 0;
      return (
        <span className="flex flex-col gap-0.5">
          <AdminViewLink href={href({ deploy: item.version, before: null })} className="inline-flex min-h-11 items-center text-ink underline-offset-4 hover:underline mouse:min-h-0">
            {t("deploy.row", { version: item.version, commits: item.commits.length, files: item.filesChanged })}
          </AdminViewLink>
          <span className="text-xs">
            <AdminViewLink
              href={`${ADMIN_PATH}/chyby?first=${item.version}`}
              className={cn(
                "inline-flex min-h-11 items-center underline-offset-4 hover:underline mouse:min-h-0",
                fresh > 0 ? "text-pink" : "text-ink-muted",
              )}
            >
              {t("deploy.newErrors", { count: fresh })}
            </AdminViewLink>
          </span>
        </span>
      );
    }
    case "migration":
      return (
        <span className="flex flex-col gap-0.5">
          <span className="font-mono text-xs text-ink [overflow-wrap:anywhere]">{item.name}</span>
          <span className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <AdminViewLink
              href={href({ deploy: item.version, before: null })}
              className="inline-flex min-h-11 items-center underline-offset-4 hover:underline mouse:min-h-0"
            >
              {t("migration.with", { version: item.version })}
            </AdminViewLink>
            <MigrationState applied={applied.get(item.name) ?? null} />
          </span>
        </span>
      );
    case "system":
      return item.kind === "cron" ? (
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-ink">{t("systemRow.cron", { job: item.job ?? "–" })}</span>
          {item.ok !== null && (
            <StatusPill tone={item.ok ? "green" : "pink"}>{t(item.ok ? "systemRow.ok" : "systemRow.failed")}</StatusPill>
          )}
        </span>
      ) : (
        <span className="text-ink">{t(`systemRow.${item.kind}`)}</span>
      );
  }
}

/** The same rows as CSV, and the administrators' whole audit for whoever may export it. */
async function ExportFooter({
  filters,
  kept,
  fullAudit,
}: {
  filters: ChangesFilters;
  kept: string;
  fullAudit: boolean;
}) {
  const t = await getTranslations("admin.audit");
  const query = changesSearch({ ...filters, before: null, deploy: null }, kept);
  return (
    <div
      id="audit-export"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm"
    >
      <span className="text-ink-muted">{t("exportHint")}</span>
      <span className="flex flex-wrap gap-2">
        <AuditExportButton
          href={`${PATH}/export${query ? `${query}&scope=changes` : "?scope=changes"}`}
          label={t("export")}
        />
        {fullAudit && <AuditExportButton href={`${PATH}/export`} label={t("exportAudit")} />}
      </span>
    </div>
  );
}

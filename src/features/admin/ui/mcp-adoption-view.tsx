import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { StatusPill } from "@/components/ui/status-pill";
import { formatDateTime, formatNumber, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ADMIN_PATH } from "../access";
import { ADMIN_FORMAT_SETTINGS } from "../format-metric";
import {
  ACCOUNT_FILTERS,
  shareOf,
  type AccountFilter,
  type AccountSort,
} from "../mcp-adoption";
import {
  ACCOUNTS_PAGE,
  loadMcpAccount,
  loadMcpAccounts,
  loadMcpAdoption,
  loadMcpFunnel,
  loadMcpTrend,
  type McpAccount,
} from "../server/mcp-adoption-data";
import { peopleNamer } from "../server/people";
import { safe, type AdminQuery } from "../server/metrics-data";
import { buildTable } from "../table";
import { serializeAdminView } from "../view-state";
import { AdminChart } from "./admin-chart";
import { AdminViewLink } from "./admin-view";
import { AdminCard, AdminEmpty, BlockGrid, CardSkeleton, PageSection } from "./blocks";
import { DataTable } from "./data-blocks";
import { Show } from "./admin-page";
import { ServerPager, ServerTable, type ServerColumn } from "./server-table";

const count = (value: number) => formatNumber(value, {}, ADMIN_FORMAT_SETTINGS);
const percent = (value: number | null) =>
  value === null ? "–" : formatNumber(value, { style: "percent", decimals: 1 }, ADMIN_FORMAT_SETTINGS);

function Figure({ label, value, hint, testId }: { label: string; value: string; hint?: string; testId?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" data-testid={testId}>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="text-lg font-semibold text-ink tabular-nums">{value}</dd>
      {hint && <dd className="text-xs text-ink-soft">{hint}</dd>}
    </div>
  );
}

/**
 * The tab "AI connection" of AI and Grady (38.3): how many of the active
 * accounts have an AI connected and use it, the course by weeks, which AI
 * and level, where the window of 38.2 loses people, what the built-in Grady
 * costs with and without a connection, and the accounts. Counts and who is
 * connected only; nothing a connected AI did.
 */
export async function McpAdoptionTab({
  q,
  filter,
  sort,
  page,
}: {
  q: AdminQuery;
  filter: AccountFilter;
  sort: AccountSort;
  page: number;
}) {
  const t = await getTranslations("admin.ai.mcp");
  return (
    <div className="flex flex-col gap-6" data-testid="mcp-adoption">
      <p className="text-sm text-ink-soft">{t("definitions")}</p>
      <OverviewCards q={q} />
      <PageSection title={t("funnel.sectionTitle")} description={t("funnel.sectionDescription")}>
        <FunnelCard q={q} />
      </PageSection>
      <PageSection title={t("costs.sectionTitle")}>
        <CostsCard q={q} />
      </PageSection>
      <PageSection title={t("accounts.sectionTitle")} description={t("accounts.sectionDescription")}>
        <AccountsCard q={q} filter={filter} sort={sort} page={page} />
      </PageSection>
    </div>
  );
}

async function OverviewCards({ q }: { q: AdminQuery }) {
  const [adoption, trend, t, tAi, tLevel] = await Promise.all([
    safe("mcp adoption", () => loadMcpAdoption(q)),
    safe("mcp trend", () => loadMcpTrend(q)),
    getTranslations("admin.ai.mcp"),
    getTranslations("mcp.clients"),
    getTranslations("admin.ai.mcp.levels"),
  ]);
  return (
    <>
      <AdminCard title={t("share.title")} description={t("share.description")} id="mcp-podil">
        <Show loaded={adoption}>
          {(data) => (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <Figure label={t("share.active")} value={count(data.active)} testId="mcp-active" />
              <Figure
                label={t("share.connected")}
                value={percent(data.connectedShare)}
                hint={t("share.ofAccounts", { count: data.connected })}
                testId="mcp-connected"
              />
              <Figure
                label={t("share.used")}
                value={percent(data.usedShare)}
                hint={t("share.ofAccounts", { count: data.used })}
                testId="mcp-used"
              />
              <Figure
                label={t("share.anyone")}
                value={count(data.accountsConnected)}
                hint={t("share.anyoneHint")}
                testId="mcp-anyone"
              />
            </dl>
          )}
        </Show>
        <Show loaded={trend}>
          {(chart) =>
            chart.rows.length > 0 ? (
              <AdminChart data={chart} title={t("share.chartTitle")} />
            ) : (
              <AdminEmpty hint={t("share.chartEmpty")} />
            )
          }
        </Show>
      </AdminCard>
      <Show loaded={adoption}>
        {(data) => (
          <BlockGrid>
            <AdminCard title={t("byAi.title")} description={t("byAi.description")}>
              <DataTable
                id="mcp.by_ai"
                emptyHint={t("byAi.empty")}
                table={buildTable(data.byAi, [
                  {
                    key: "ai",
                    label: t("byAi.column"),
                    render: (row) => tAi(`${row.ai}.name`),
                    csv: (row) => row.ai,
                  },
                  {
                    key: "accounts",
                    label: t("columns.accounts"),
                    align: "right",
                    render: (row) => count(row.accounts),
                    csv: (row) => row.accounts,
                  },
                  {
                    key: "share",
                    label: t("columns.share"),
                    align: "right",
                    render: (row) => percent(shareOf(row.accounts, data.accountsConnected)),
                    csv: (row) => shareOf(row.accounts, data.accountsConnected),
                  },
                ])}
              />
            </AdminCard>
            <AdminCard title={t("byLevel.title")} description={t("byLevel.description")}>
              <DataTable
                id="mcp.by_level"
                table={buildTable(data.byLevel, [
                  {
                    key: "level",
                    label: t("byLevel.column"),
                    render: (row) => tLevel(row.level),
                    csv: (row) => row.level,
                  },
                  {
                    key: "accounts",
                    label: t("columns.accounts"),
                    align: "right",
                    render: (row) => count(row.accounts),
                    csv: (row) => row.accounts,
                  },
                  {
                    key: "share",
                    label: t("columns.share"),
                    align: "right",
                    render: (row) => percent(shareOf(row.accounts, data.accountsConnected)),
                    csv: (row) => shareOf(row.accounts, data.accountsConnected),
                  },
                ])}
              />
            </AdminCard>
          </BlockGrid>
        )}
      </Show>
    </>
  );
}

async function FunnelCard({ q }: { q: AdminQuery }) {
  const [loaded, t, tAi] = await Promise.all([
    safe("mcp funnel", () => loadMcpFunnel(q)),
    getTranslations("admin.ai.mcp.funnel"),
    getTranslations("mcp.clients"),
  ]);
  const name = (ai: string) => tAi(`${ai}.name`);
  return (
    <AdminCard title={t("title")} description={t("description")} id="mcp-okno">
      <Show loaded={loaded}>
        {(data) =>
          data.shown === 0 ? (
            <AdminEmpty hint={t("empty")} />
          ) : (
            <div className="flex flex-col gap-4">
              <ol className="grid gap-2 sm:grid-cols-3" data-testid="mcp-funnel-steps">
                {[
                  { key: "shown", value: data.shown, of: null },
                  { key: "picked", value: data.picked, of: data.shown },
                  { key: "connected", value: data.connected, of: data.picked },
                ].map((step) => (
                  <li key={step.key} className="flex flex-col gap-0.5 rounded-xl border border-line px-3 py-2">
                    <span className="text-xs text-ink-muted">{t(`steps.${step.key}`)}</span>
                    <span className="text-lg font-semibold text-ink tabular-nums">{count(step.value)}</span>
                    {step.of !== null && (
                      <span className="text-xs text-ink-soft">
                        {t("ofPrevious", { value: percent(shareOf(step.value, step.of)) })}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
              <p className="text-xs text-ink-muted">{t("others", { none: data.none, later: data.later })}</p>
              {data.byAi.length === 0 ? (
                <AdminEmpty hint={t("noAi")} />
              ) : (
                <div className="flex flex-col gap-3">
                  {data.byAi.map((ai) => (
                    <div key={ai.ai} className="flex flex-col gap-1.5 rounded-xl border border-line px-3 py-2.5" data-testid={`mcp-funnel-${ai.ai}`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="text-sm font-medium text-ink">{name(ai.ai)}</span>
                        <span className="text-xs text-ink-soft tabular-nums">
                          {t("row", { picked: ai.picked, opened: ai.opened, connected: ai.connected })}
                        </span>
                      </div>
                      {ai.steps.length > 0 && (
                        <p className="text-xs text-ink-soft tabular-nums">
                          {ai.steps.map((step) => t("step", { step: step.step, users: step.users })).join(" · ")}
                        </p>
                      )}
                      <p className={cn("text-xs", ai.worst ? "text-pink" : "text-ink-muted")}>
                        {ai.worst
                          ? t("worst", {
                              from: ai.worst.from === "picked" ? t("stage.picked") : t("stage.step", { step: ai.worst.from }),
                              to: ai.worst.to === "connected" ? t("stage.connected") : t("stage.step", { step: ai.worst.to }),
                              lost: ai.worst.lost,
                            })
                          : t("noLoss")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        }
      </Show>
    </AdminCard>
  );
}

async function CostsCard({ q }: { q: AdminQuery }) {
  const [loaded, t] = await Promise.all([
    safe("mcp costs", () => loadMcpAdoption(q).then((data) => data.costs)),
    getTranslations("admin.ai.mcp.costs"),
  ]);
  const usd = (value: number | null) => (value === null ? "–" : formatUsd(value, ADMIN_FORMAT_SETTINGS));
  return (
    <AdminCard title={t("title")} description={t("description")} id="mcp-naklady">
      <Show loaded={loaded}>
        {(costs) => (
          <div className="flex flex-col gap-3">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <Figure
                label={t("with")}
                value={usd(costs.avgWith)}
                hint={t("accounts", { count: costs.withAccounts })}
                testId="mcp-cost-with"
              />
              <Figure
                label={t("without")}
                value={usd(costs.avgWithout)}
                hint={t("accounts", { count: costs.withoutAccounts })}
                testId="mcp-cost-without"
              />
              <Figure
                label={t("saving")}
                value={usd(costs.estimatedSavingUsd)}
                hint={costs.reliable ? t("perMonth") : t("thin")}
                testId="mcp-cost-saving"
              />
            </dl>
            <p className="rounded-xl border border-line bg-canvas/40 px-3 py-2 text-xs leading-5 text-ink-soft" data-testid="mcp-cost-caveat">
              {t("caveat")}
            </p>
          </div>
        )}
      </Show>
    </AdminCard>
  );
}

async function AccountsCard({
  q,
  filter,
  sort,
  page,
}: {
  q: AdminQuery;
  filter: AccountFilter;
  sort: AccountSort;
  page: number;
}) {
  const [loaded, t, tAi, tLevel] = await Promise.all([
    safe("mcp accounts", () => loadMcpAccounts(q, { filter, sort, page })),
    getTranslations("admin.ai.mcp.accounts"),
    getTranslations("mcp.clients"),
    getTranslations("admin.ai.mcp.levels"),
  ]);
  const nameOf = await peopleNamer(loaded.ok ? loaded.data.rows.map((row) => row.userId) : []);
  const kept = serializeAdminView(q.view);
  const hrefFor = (next: { filter?: AccountFilter; sort?: AccountSort; page?: number }) => {
    const p = new URLSearchParams(kept);
    p.set("tab", "mcp");
    const nextFilter = next.filter ?? filter;
    const nextSort = next.sort ?? sort;
    if (nextFilter !== "all") p.set("filter", nextFilter);
    if (nextSort !== "used") p.set("sort", nextSort);
    if (next.page) p.set("page", String(next.page));
    return `${ADMIN_PATH}/ai?${p.toString()}`;
  };
  const sortColumn = (key: AccountSort): Pick<ServerColumn, "sortHref" | "sorted"> => ({
    sortHref: hrefFor({ sort: key, page: 0 }),
    sorted: sort === key ? "desc" : null,
  });
  const aiName = (ai: string) => tAi(`${ai}.name`);
  const columns: ServerColumn[] = [
    { key: "user", label: t("columns.user") },
    { key: "state", label: t("columns.state") },
    { key: "ai", label: t("columns.ai") },
    { key: "level", label: t("columns.level") },
    { key: "connected", label: t("columns.connectedAt"), ...sortColumn("connected") },
    { key: "used", label: t("columns.lastUsed"), ...sortColumn("used") },
    { key: "calls", label: t("columns.calls"), align: "right", ...sortColumn("calls") },
  ];
  return (
    <AdminCard title={t("title")} description={t("description")} id="mcp-ucty">
      <nav aria-label={t("filters")} className="flex flex-wrap gap-1.5">
        {ACCOUNT_FILTERS.map((value) => (
          <AdminViewLink
            key={value}
            href={hrefFor({ filter: value, page: 0 })}
            aria-current={value === filter ? "page" : undefined}
            className={cn(
              "flex h-11 items-center rounded-full border px-3 text-xs outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-8",
              value === filter
                ? "border-violet/60 bg-violet/10 font-medium text-ink"
                : "border-line text-ink-soft hover:text-ink",
            )}
          >
            {t(`filter.${value}`)}
          </AdminViewLink>
        ))}
      </nav>
      <Show loaded={loaded}>
        {({ rows, total }) =>
          rows.length === 0 ? (
            <AdminEmpty hint={t("empty")} />
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-ink-muted tabular-nums" data-testid="mcp-accounts-total">
                {t("total", { count: total })}
              </p>
              <ServerTable
                columns={columns}
                minWidth="50rem"
                caption={t("title")}
                rows={rows.map((row: McpAccount) => ({
                  key: row.userId,
                  cells: [
                    <Link
                      key="name"
                      href={`${ADMIN_PATH}/uzivatele/${row.userId}`}
                      prefetch={false}
                      className="inline-flex min-h-11 max-w-64 items-center truncate font-medium text-ink underline-offset-2 hover:text-violet hover:underline mouse:min-h-0"
                    >
                      {nameOf(row.userId)}
                    </Link>,
                    <StatusPill key="state" tone={row.connected ? "green" : "neutral"} className="h-5 px-2 text-xs">
                      {row.connected ? t("state.connected") : t("state.none")}
                    </StatusPill>,
                    row.ais.length > 0 ? row.ais.map(aiName).join(", ") : "–",
                    row.level ? tLevel(row.level) : "–",
                    <span key="since" className="tabular-nums">
                      {row.connectedAt ? formatDateTime(new Date(row.connectedAt), ADMIN_FORMAT_SETTINGS) : "–"}
                    </span>,
                    <span key="last" className="tabular-nums">
                      {row.lastUsedAt ? formatDateTime(new Date(row.lastUsedAt), ADMIN_FORMAT_SETTINGS) : "–"}
                    </span>,
                    count(row.calls30d),
                  ],
                }))}
              />
              <ServerPager
                page={page}
                hasMore={(page + 1) * ACCOUNTS_PAGE < total}
                hrefFor={(n) => hrefFor({ page: n })}
                labels={{
                  pagination: t("pagination"),
                  newer: t("newer"),
                  older: t("older"),
                  page: t("page", { page: page + 1 }),
                }}
              />
            </div>
          )
        }
      </Show>
    </AdminCard>
  );
}

export function McpAdoptionFallback() {
  return (
    <div className="flex flex-col gap-4">
      <CardSkeleton height={320} />
      <CardSkeleton height={220} />
    </div>
  );
}

/** The same figures for one account, on its detail page in the administration. */
export async function McpAccountCard({ userId }: { userId: string }) {
  const [loaded, t, tAi, tLevel] = await Promise.all([
    safe("mcp account", () => loadMcpAccount(userId)),
    getTranslations("admin.ai.mcp.accounts"),
    getTranslations("mcp.clients"),
    getTranslations("admin.ai.mcp.levels"),
  ]);
  return (
    <AdminCard title={t("detailTitle")} description={t("detailDescription")} id="mcp-ucet">
      <Show loaded={loaded}>
        {(account) =>
          !account ? (
            <AdminEmpty hint={t("empty")} />
          ) : (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3" data-testid="mcp-account">
              <Figure
                label={t("columns.state")}
                value={account.connected ? t("state.connected") : t("state.none")}
              />
              <Figure
                label={t("columns.ai")}
                value={account.ais.length > 0 ? account.ais.map((ai) => tAi(`${ai}.name`)).join(", ") : "–"}
              />
              <Figure label={t("columns.level")} value={account.level ? tLevel(account.level) : "–"} />
              <Figure
                label={t("columns.lastUsed")}
                value={account.lastUsedAt ? formatDateTime(new Date(account.lastUsedAt), ADMIN_FORMAT_SETTINGS) : "–"}
              />
              <Figure label={t("columns.calls")} value={count(account.calls30d)} hint={t("detailCallsHint")} />
            </dl>
          )
        }
      </Show>
    </AdminCard>
  );
}

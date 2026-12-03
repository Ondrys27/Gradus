import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ADMIN_PATH } from "@/features/admin/access";
import { ADMIN_FORMAT_SETTINGS } from "@/features/admin/format-metric";
import {
  funnelOf,
  isMarketingGroup,
  MARKETING_GROUPS,
  MARKETING_TABS,
  parseMarketingTab,
  totalOf,
  type MarketingGroup,
  type MarketingRow,
} from "@/features/admin/marketing";
import { logAdminAction } from "@/features/admin/server/audit";
import { requireAdmin } from "@/features/admin/server/guard";
import {
  loadMarketingSources,
  loadTrackedLinks,
  loadWaitlistOverview,
  rangeOf,
} from "@/features/admin/server/marketing-data";
import { adminQuery, safe, type AdminQuery } from "@/features/admin/server/metrics-data";
import { loadPromoCodes } from "@/features/admin/server/promo-data";
import { adminCan, type AdminActor } from "@/features/admin/roles";
import { AdminChart } from "@/features/admin/ui/admin-chart";
import { AdminPageHeader, Show } from "@/features/admin/ui/admin-page";
import { AdminViewLink } from "@/features/admin/ui/admin-view";
import { AdminCard, BlockGrid, CardSkeleton, FiguresSkeleton } from "@/features/admin/ui/blocks";
import {
  CopyText,
  LinkQrButton,
  TrackedLinkForm,
  WaitlistInviteCard,
} from "@/features/admin/ui/marketing-controls";
import { parseAdminView, viewQuery } from "@/features/admin/view-state";
import { fullLink, shortLink } from "@/features/marketing/attribution/links";
import { formatCalendarDate, formatNumber } from "@/lib/format";
import { isPublicSignupEnabled } from "@/lib/signup";
import { siteOrigin } from "@/lib/site-origin";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.marketing");
  return { title: t("title") };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const n = (value: number) => formatNumber(value, {}, ADMIN_FORMAT_SETTINGS);
const pct = (value: number | null) =>
  value === null ? "–" : formatNumber(value, { style: "percent", decimals: value < 0.1 && value > 0 ? 1 : 0 }, ADMIN_FORMAT_SETTINGS);

/**
 * Administration → Marketing (34.3): where people come from. Sources = the
 * funnel clicks → waitlist → accounts → paying of the period, the days and a
 * table by channel, campaign, content or day; Links = the generator of
 * tracked links and every link with its numbers; Waitlist = the list now and
 * its invitation after launch. Counts only, never an e-mail; the period and
 * the internal accounts follow the bar.
 */
export default async function AdminMarketingPage({ searchParams }: Props) {
  const context = await requireAdmin();
  const params = await searchParams;
  const tab = parseMarketingTab(first(params.tab));
  await logAdminAction(context, "view", `marketing.${tab}`);
  const q = adminQuery(params, "marketing");
  const rawGroup = first(params.by);
  const group: MarketingGroup = isMarketingGroup(rawGroup) ? rawGroup : "source";
  const t = await getTranslations("admin.marketing");
  const query = viewQuery(parseAdminView(params));
  const withQuery = (extra: Record<string, string>) => {
    const search = new URLSearchParams(query.slice(1));
    for (const [key, value] of Object.entries(extra)) search.set(key, value);
    const text = search.toString();
    return `${ADMIN_PATH}/marketing${text ? `?${text}` : ""}`;
  };

  const tabs = (
    <nav aria-label={t("tabs")} className="flex gap-1 overflow-x-auto" data-testid="marketing-tabs">
      {MARKETING_TABS.map((value) => (
        <AdminViewLink
          key={value}
          href={withQuery(value === "sources" ? {} : { tab: value })}
          aria-current={value === tab ? "page" : undefined}
          className={cn(
            "flex h-11 shrink-0 items-center border-b-2 px-2.5 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-8",
            value === tab ? "border-violet font-medium text-ink" : "border-transparent text-ink-soft hover:text-ink",
          )}
        >
          {t(`tab.${value}`)}
        </AdminViewLink>
      ))}
    </nav>
  );

  return (
    <>
      <AdminPageHeader section="marketing" q={q} extra={tabs} />
      <div className="flex flex-col gap-4">
        {tab === "sources" && (
          <Suspense fallback={<FiguresSkeleton />}>
            <Sources q={q} group={group} groupHref={(by) => withQuery({ by })} />
          </Suspense>
        )}
        {tab === "links" && (
          <>
            <AdminCard title={t("links.generatorTitle")} description={t("links.generatorDescription")} id="marketing-links">
              <TrackedLinkForm />
            </AdminCard>
            <Suspense fallback={<CardSkeleton />}>
              <Links q={q} />
            </Suspense>
          </>
        )}
        {tab === "waitlist" && (
          <Suspense fallback={<CardSkeleton />}>
            <Waitlist q={q} actor={context} />
          </Suspense>
        )}
      </div>
    </>
  );
}

async function Sources({
  q,
  group,
  groupHref,
}: {
  q: AdminQuery;
  group: MarketingGroup;
  groupHref: (by: MarketingGroup) => string;
}) {
  const [loaded, t] = await Promise.all([
    safe("marketing sources", () => loadMarketingSources(q, group)),
    getTranslations("admin.marketing"),
  ]);
  return (
    <Show loaded={loaded}>
      {({ table, chart, daily }) => {
        const total = totalOf(daily);
        const funnel = funnelOf(total);
        return (
          <>
            <ol
              className="grid grid-cols-2 gap-3 xl:grid-cols-4"
              aria-label={t("funnel.title")}
              data-testid="marketing-funnel"
              id="marketing-sources"
            >
              {funnel.map((step) => (
                <li
                  key={step.step}
                  className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4"
                  data-testid={`marketing-funnel-${step.step}`}
                >
                  <span className="text-xs text-ink-muted">{t(`funnel.${step.step}`)}</span>
                  <span className="text-2xl font-semibold text-ink tabular-nums">{n(step.value)}</span>
                  <span className="text-xs text-ink-soft">
                    {step.rate === null && step.step === "clicks"
                      ? t("funnel.clicksNote")
                      : t("funnel.rate", { rate: pct(step.rate) })}
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-ink-muted">
              {t("funnel.note", { confirmed: n(total.confirmed), withAccount: n(total.withAccount) })}
            </p>
            <BlockGrid>
              <AdminCard title={t("chartTitle")} description={t("chartDescription")} wide>
                <AdminChart data={chart} title={t("chartTitle")} />
              </AdminCard>
            </BlockGrid>
            <AdminCard
              title={t("table.title")}
              description={t("table.description")}
              actions={
                <nav aria-label={t("table.groupBy")} className="flex flex-wrap gap-1">
                  {MARKETING_GROUPS.map((value) => (
                    <AdminViewLink
                      key={value}
                      href={groupHref(value)}
                      aria-current={value === group ? "page" : undefined}
                      className={cn(
                        "inline-flex h-11 items-center rounded-full px-3 text-xs outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-7",
                        value === group ? "bg-violet/20 font-medium text-ink" : "text-ink-soft hover:text-ink",
                      )}
                    >
                      {t(`groups.${value}`)}
                    </AdminViewLink>
                  ))}
                </nav>
              }
            >
              <SourcesTable rows={table} group={group} />
            </AdminCard>
          </>
        );
      }}
    </Show>
  );
}

async function SourcesTable({ rows, group }: { rows: MarketingRow[]; group: MarketingGroup }) {
  const t = await getTranslations("admin.marketing");
  if (rows.length === 0) return <p className="text-sm text-ink-muted">{t("table.empty")}</p>;
  const label = (row: MarketingRow) => {
    if (row.key === null) return t("table.none");
    if (group === "day") return formatCalendarDate(row.key as Parameters<typeof formatCalendarDate>[0], ADMIN_FORMAT_SETTINGS);
    if (group === "source" && t.has(`sources.${row.key}`)) return t(`sources.${row.key}`);
    return row.key;
  };
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm" data-testid="marketing-table">
        <thead>
          <tr className="text-left text-xs text-ink-muted">
            <th className="py-2 pr-4 font-medium">{t(`groups.${group}`)}</th>
            {(["clicks", "waitlist", "confirmed", "accounts", "paying"] as const).map((column) => (
              <th key={column} className="py-2 pr-4 text-right font-medium last:pr-0">
                {t(`columns.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key ?? "none"} className="border-t border-line/60" data-testid="marketing-row" data-key={row.key ?? ""}>
              <td className={cn("py-2 pr-4", group === "source" || group === "day" ? "text-ink" : "font-mono text-ink")}>
                {label(row)}
              </td>
              <td className="py-2 pr-4 text-right text-ink-soft tabular-nums">{n(row.clicks)}</td>
              <td className="py-2 pr-4 text-right font-semibold text-ink tabular-nums" data-testid="marketing-row-waitlist">
                {n(row.waitlist)}
              </td>
              <td className="py-2 pr-4 text-right text-ink-soft tabular-nums">{n(row.confirmed)}</td>
              <td className="py-2 pr-4 text-right font-semibold text-ink tabular-nums" data-testid="marketing-row-accounts">
                {n(row.accounts)}
              </td>
              <td className="py-2 text-right text-ink-soft tabular-nums">{n(row.paying)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Links({ q }: { q: AdminQuery }) {
  const [loaded, origin, t] = await Promise.all([
    safe("tracked links", () => loadTrackedLinks(rangeOf(q))),
    siteOrigin(),
    getTranslations("admin.marketing.links"),
  ]);
  return (
    <AdminCard title={t("listTitle")} description={t("listDescription")}>
      <Show loaded={loaded}>
        {(links) =>
          links.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("empty")}</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm" data-testid="marketing-links">
                <thead>
                  <tr className="text-left text-xs text-ink-muted">
                    <th className="py-2 pr-4 font-medium">{t("columns.link")}</th>
                    <th className="py-2 pr-4 font-medium">{t("columns.campaign")}</th>
                    <th className="py-2 pr-4 font-medium">{t("columns.created")}</th>
                    {(["clicks", "waitlist", "accounts", "paying"] as const).map((column) => (
                      <th key={column} className="py-2 pr-4 text-right font-medium">
                        {t(`columns.${column}`)}
                      </th>
                    ))}
                    <th className="py-2 text-right font-medium">
                      <span className="sr-only">{t("columns.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {links.map((link) => {
                    const short = shortLink(origin, link.code);
                    const full = fullLink(origin, { ...link, target: link.targetPath });
                    return (
                      <tr key={link.id} className="border-t border-line/60 align-top" data-testid="marketing-link-row">
                        <td className="py-2 pr-4">
                          <span className="block font-mono text-ink">/x/{link.code}</span>
                          <span className="text-xs text-ink-muted">
                            {t(`channels.${link.channel}`)} · {link.targetPath}
                          </span>
                        </td>
                        <td className="py-2 pr-4">
                          <span className="block font-mono text-ink">{link.campaign}</span>
                          {link.content && <span className="font-mono text-xs text-ink-muted">{link.content}</span>}
                        </td>
                        <td className="py-2 pr-4 text-ink-soft">
                          {formatCalendarDate(link.createdAt.slice(0, 10) as Parameters<typeof formatCalendarDate>[0], ADMIN_FORMAT_SETTINGS)}
                        </td>
                        <td className="py-2 pr-4 text-right text-ink tabular-nums">{n(link.clicks)}</td>
                        <td className="py-2 pr-4 text-right text-ink tabular-nums">{n(link.waitlist)}</td>
                        <td className="py-2 pr-4 text-right font-semibold text-ink tabular-nums">{n(link.accounts)}</td>
                        <td className="py-2 pr-4 text-right text-ink-soft tabular-nums">{n(link.paying)}</td>
                        <td className="py-2">
                          <div className="flex flex-wrap justify-end gap-1">
                            <CopyText value={short} label={t("copyShort")} />
                            <CopyText value={full} label={t("copyFull")} />
                            <LinkQrButton link={short} code={link.code} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        }
      </Show>
    </AdminCard>
  );
}

async function Waitlist({ q, actor }: { q: AdminQuery; actor: AdminActor }) {
  const mayInvite = adminCan(actor, "inviteWaitlist");
  const [overview, codes, t, tBenefit] = await Promise.all([
    safe("waitlist overview", () => loadWaitlistOverview(q.view.internal)),
    mayInvite ? safe("promo codes", loadPromoCodes) : Promise.resolve({ ok: true as const, data: [] }),
    getTranslations("admin.marketing.waitlist"),
    getTranslations("promo.benefit"),
  ]);
  const now = Date.now();
  const activeCodes = codes.ok
    ? codes.data
        .filter(
          (code) =>
            code.active &&
            (!code.validTo || Date.parse(code.validTo) > now) &&
            (code.maxUses === null || code.stats.redemptions < code.maxUses),
        )
        .map((code) => ({ code: code.code, label: `${code.code} · ${tBenefit(code.benefit, { value: code.benefitValue })}` }))
    : [];
  return (
    <Show loaded={overview}>
      {(data) => (
        <>
          <ul className="grid grid-cols-2 gap-3 xl:grid-cols-5" data-testid="waitlist-overview">
            {(["total", "confirmed", "withAccount", "invited", "invitable"] as const).map((key) => (
              <li key={key} className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
                <span className="text-xs text-ink-muted">{t(`figures.${key}`)}</span>
                <span className="text-2xl font-semibold text-ink tabular-nums" data-testid={`waitlist-${key}`}>
                  {n(data[key])}
                </span>
              </li>
            ))}
          </ul>
          <AdminCard title={t("inviteTitle")} description={t("inviteDescription")} id="waitlist-invite">
            {mayInvite ? (
              <WaitlistInviteCard invitable={data.invitable} signupOpen={isPublicSignupEnabled()} codes={activeCodes} />
            ) : (
              <p className="text-sm text-ink-muted">{t("inviteLimited")}</p>
            )}
          </AdminCard>
        </>
      )}
    </Show>
  );
}

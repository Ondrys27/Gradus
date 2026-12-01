import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ADMIN_PATH } from "@/features/admin/access";
import { GUIDE_FAQ_PAGE_SIZE } from "@/features/admin/guide-faq";
import { adminCan } from "@/features/admin/roles";
import { logAdminAction } from "@/features/admin/server/audit";
import { loadGuideFaq } from "@/features/admin/server/guide-faq-data";
import { requireAdmin } from "@/features/admin/server/guard";
import { adminQuery, safe, type AdminQuery } from "@/features/admin/server/metrics-data";
import { AdminPageHeader, Show } from "@/features/admin/ui/admin-page";
import { AdminCard, AdminEmpty, CardSkeleton } from "@/features/admin/ui/blocks";
import { GuideFaqList } from "@/features/admin/ui/guide-faq-list";
import { ServerPager } from "@/features/admin/ui/server-table";
import { parseAdminView, viewQuery } from "@/features/admin/view-state";
import { APP_SECTION_PLACES } from "@/features/tutorial/guide/sections";
import { UI_MAP } from "@/features/tutorial/ui-map";
import { APP_GUIDE_SECTIONS, isAdminGuideSection } from "@/features/tutorial/ui-map/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.questions");
  return { title: t("title") };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PATH = `${ADMIN_PATH}/otazky`;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const SECTIONS: readonly string[] = [...APP_GUIDE_SECTIONS, "none"];

const selectClass =
  "h-11 rounded-lg border border-line bg-canvas px-2 text-sm text-ink outline-none focus-visible:ring-3 focus-visible:ring-violet/40 mouse:h-9";

/**
 * Product → What people ask (32.3): the questions to Grady's guide by how
 * often they were asked in the period, each with its answer; a frequent one
 * is marked as an unclear place of the app with a link to its section. The
 * owner and a full admin correct an answer (the corrected version is then
 * served to everyone), publish it in the help on the website or delete it;
 * a limited admin reads. Nothing is published on its own.
 */
export default async function AdminQuestionsPage({ searchParams }: Props) {
  const context = await requireAdmin();
  await logAdminAction(context, "view", "questions");
  const params = await searchParams;
  const q = adminQuery(params, "questions");
  const kept = viewQuery(parseAdminView(params));
  const rawSection = first(params.section) ?? "";
  const section = SECTIONS.includes(rawSection) ? rawSection : null;
  const page = Math.max(0, Math.min(1000, Number.parseInt(first(params.page) ?? "0", 10) || 0));
  const t = await getTranslations("admin.questions");
  const tGuides = await getTranslations("tutorial.guides");
  const sectionName = (key: string) =>
    key !== "none" && tGuides.has(`${key}.name` as never) ? tGuides(`${key}.name` as never) : t("general");
  const hidden = [...new URLSearchParams(kept.replace(/^\?/, ""))];

  return (
    <>
      <AdminPageHeader section="questions" q={q} />
      <div className="flex flex-col gap-4">
        <p className="max-w-3xl text-sm text-ink-soft">{t("intro")}</p>
        <form
          method="get"
          action={PATH}
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4"
        >
          {hidden.map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          <label className="flex flex-col gap-1 text-xs text-ink-muted">
            {t("filters.section")}
            <select name="section" defaultValue={section ?? ""} className={selectClass} data-testid="questions-section">
              <option value="">{t("filters.anySection")}</option>
              {SECTIONS.map((key) => (
                <option key={key} value={key}>
                  {sectionName(key)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 mouse:h-10"
          >
            {t("filters.submit")}
          </button>
          {section && (
            <Link
              href={`${PATH}${kept}`}
              prefetch={false}
              className="flex h-11 items-center text-sm text-ink-soft underline-offset-4 hover:underline mouse:h-9"
            >
              {t("filters.clear")}
            </Link>
          )}
        </form>
        <Suspense fallback={<CardSkeleton height={420} />}>
          <Questions
            q={q}
            section={section}
            page={page}
            kept={kept}
            canEdit={adminCan(context, "editGuideFaq")}
            sectionNames={Object.fromEntries(SECTIONS.map((key) => [key, sectionName(key)]))}
          />
        </Suspense>
      </div>
    </>
  );
}

async function Questions({
  q,
  section,
  page,
  kept,
  canEdit,
  sectionNames,
}: {
  q: AdminQuery;
  section: string | null;
  page: number;
  kept: string;
  canEdit: boolean;
  sectionNames: Record<string, string>;
}) {
  const [loaded, t, tUi] = await Promise.all([
    safe("guide questions", () => loadGuideFaq(q, { section, page })),
    getTranslations("admin.questions"),
    getTranslations("tutorial.ui"),
  ]);
  // The controls the steps may point at, named as the app names them.
  const controls = UI_MAP.filter((element) => !isAdminGuideSection(element.section)).map((element) => ({
    key: element.key,
    name: tUi.has(`${element.key}.name` as never) ? tUi(`${element.key}.name` as never) : element.key,
  }));
  const hrefFor = (next: number) => {
    const search = new URLSearchParams(kept.replace(/^\?/, ""));
    if (section) search.set("section", section);
    if (next > 0) search.set("page", String(next));
    const query = search.toString();
    return `${PATH}${query ? `?${query}` : ""}`;
  };
  return (
    <AdminCard title={t("listTitle")} description={t("listDescription")} id="guide-questions" wide>
      <Show loaded={loaded}>
        {({ rows, total }) =>
          rows.length === 0 ? (
            <AdminEmpty title={t("empty")} hint={t("emptyHint")} />
          ) : (
            <div className="flex flex-col gap-3">
              <GuideFaqList
                rows={rows}
                canEdit={canEdit}
                sectionNames={sectionNames}
                sectionPaths={Object.fromEntries(
                  Object.entries(APP_SECTION_PLACES).map(([key, place]) => [key, place.path]),
                )}
                controls={controls}
              />
              <ServerPager
                page={page}
                hasMore={(page + 1) * GUIDE_FAQ_PAGE_SIZE < total}
                hrefFor={hrefFor}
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

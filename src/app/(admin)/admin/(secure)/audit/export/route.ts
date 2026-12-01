import { toCsv } from "@/features/admin/access";
import { auditDetailUser, describeAuditDetail } from "@/features/admin/audit-detail";
import {
  CHANGES_EXPORT_LIMIT,
  parseChangesFilters,
  type ChangeItem,
  type ChangesFilters,
} from "@/features/admin/changes";
import { commitPeople } from "@/features/admin/deployments";
import { logAdminAction } from "@/features/admin/server/audit";
import { loadAuditExport } from "@/features/admin/server/audit-data";
import { loadChanges } from "@/features/admin/server/changes-data";
import { adminAccess, adminNotFound } from "@/features/admin/server/guard";
import { adminQuery } from "@/features/admin/server/metrics-data";
import { peopleNamer } from "@/features/admin/server/people";
import { mayExport } from "@/features/admin/roles";

export const dynamic = "force-dynamic";

const CSV_HEADERS = {
  "Content-Type": "text/csv; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * `?scope=changes`: the list of changes (step 32.4) with the filters of the
 * page, up to 2 000 rows; otherwise the administrators' whole audit as
 * before. Both name people. Written to the audit before the file leaves; if
 * that fails, nothing is exported.
 */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const changes = params.scope === "changes";
  const context = await adminAccess(true);
  if (!context || !mayExport(context, changes ? "changes" : "audit")) return adminNotFound();
  const day = new Date().toISOString().slice(0, 10);

  if (changes) {
    const q = adminQuery(params, "audit");
    const filters: ChangesFilters = { ...parseChangesFilters(params), before: null, deploy: null };
    const items: ChangeItem[] = [];
    while (items.length < CHANGES_EXPORT_LIMIT) {
      const page = await loadChanges(q, filters, 500);
      items.push(...page.items);
      if (!page.next) break;
      filters.before = page.next;
    }
    if (!(await logAdminAction(context, "export", "changes"))) {
      return new Response("Audit unavailable", { status: 503 });
    }
    const nameOf = await peopleNamer(
      items.flatMap((item) => (item.source === "admin" ? [item.userId, auditDetailUser(item.detail)] : [])),
    );
    const who = (item: ChangeItem) => {
      if (item.source === "admin") return item.userId ? nameOf(item.userId) : null;
      if (item.source === "system") return null;
      const people = commitPeople(item.commits);
      return [people.claude ? `Claude Code (${people.claude})` : null, ...people.authors].filter(Boolean).join("; ");
    };
    const what = (item: ChangeItem) => {
      switch (item.source) {
        case "admin":
          return `${item.kind} ${item.target}`;
        case "deploy":
          return `${item.version} · ${item.commits.length} commits · ${item.filesChanged} files`;
        case "migration":
          return `${item.name} · ${item.version}`;
        case "system":
          return item.kind === "cron" ? `cron ${item.job ?? ""} ${item.ok === false ? "failed" : "ok"}` : item.kind;
      }
    };
    const detail = (item: ChangeItem) => {
      if (item.source === "admin") return describeAuditDetail(item.detail, "–", nameOf);
      if (item.source === "deploy") return item.commits.map((c) => `${c.sha.slice(0, 7)} ${c.subject}`).join(" | ");
      if (item.source === "system" && item.kind === "cron") {
        return [item.durationMs !== null ? `${item.durationMs} ms` : null, item.processed !== null ? `${item.processed}` : null]
          .filter(Boolean)
          .join(" · ");
      }
      return null;
    };
    const csv = toCsv(
      ["at", "source", "who", "who_id", "what", "detail", "ip_hash"],
      items.slice(0, CHANGES_EXPORT_LIMIT).map((item) => [
        item.at,
        item.source,
        who(item),
        item.source === "admin" ? item.userId : null,
        what(item),
        detail(item),
        item.source === "admin" ? item.ip : null,
      ]),
    );
    return new Response(csv, {
      headers: { ...CSV_HEADERS, "Content-Disposition": `attachment; filename="admin-changes-${day}.csv"` },
    });
  }

  const rows = await loadAuditExport();
  if (!(await logAdminAction(context, "export", "audit"))) {
    return new Response("Audit unavailable", { status: 503 });
  }
  const csv = toCsv(
    ["created_at", "user_name", "user_id", "kind", "target", "subject_name", "subject_id", "ip_hash", "detail"],
    rows.map((row) => [
      row.created_at,
      row.user_name,
      row.user_id,
      row.kind,
      row.target,
      row.subject_name,
      row.subject_id,
      row.ip_hash,
      row.detail === null ? null : JSON.stringify(row.detail),
    ]),
  );
  return new Response(csv, {
    headers: { ...CSV_HEADERS, "Content-Disposition": `attachment; filename="admin-audit-${day}.csv"` },
  });
}

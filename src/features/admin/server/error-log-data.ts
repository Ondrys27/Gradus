import "server-only";
import { APP_VERSION } from "@/lib/app-version";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ERROR_LOG_PAGE_SIZE,
  ERROR_OCCURRENCES,
  isErrorGroupStatus,
  isErrorOrigin,
  stackHead,
  type ErrorGroupStatus,
  type ErrorLogFilters,
  type ErrorOrigin,
} from "../error-log";
import type { AdminQuery } from "./metrics-data";
import { peopleDirectory, peopleNamer } from "./people";

/**
 * Operations → Errors (step 27.2): the caught errors grouped by fingerprint
 * and one group's detail. Technical data only (the scrubbed message, the
 * page without ids, the first stack lines, the browser class); read through
 * the admin client after the admin guard.
 */

export type ErrorGroupRow = {
  fingerprint: string;
  status: ErrorGroupStatus;
  returnedAt: string | null;
  lastCode: string;
  message: string;
  page: string;
  action: string | null;
  source: string;
  occurrences: number;
  users: number;
  firstAt: string;
  lastAt: string;
  lastVersion: string | null;
  /** Who it happened to (step 32.4). */
  origins: ErrorOrigin[];
  /** The signed-in person it hit most. */
  topUser: string | null;
  /** The version of its first occurrence outside development: the deployment that likely brought it. */
  firstVersion: string | null;
};

/** A person an error hit, as the log shows them: name, e-mail, company, internal or not. */
export type ErrorPerson = {
  name: string;
  email: string | null;
  company: string | null;
  internal: boolean;
};

/** Names, e-mails and companies of the people of a page of errors. */
export async function loadErrorPeople(ids: Iterable<string | null | undefined>): Promise<Map<string, ErrorPerson>> {
  const unique = [...new Set([...ids].filter((id): id is string => !!id))].slice(0, 500);
  if (!unique.length) return new Map();
  const [directory, profiles] = await Promise.all([
    peopleDirectory(unique),
    createAdminClient().from("profiles").select("id, company_name, is_internal").in("id", unique),
  ]);
  if (profiles.error) console.error("[admin] error people profiles failed", profiles.error.message);
  const profileOf = new Map((profiles.data ?? []).map((row) => [row.id, row]));
  return new Map(
    unique.map((id) => [
      id,
      {
        name: directory.nameOf(id),
        email: directory.emailOf(id),
        company: profileOf.get(id)?.company_name?.trim() || null,
        internal: profileOf.get(id)?.is_internal ?? false,
      },
    ]),
  );
}

export async function loadErrorGroups(
  q: AdminQuery,
  filters: Pick<ErrorLogFilters, "status" | "code" | "latest" | "page"> &
    Partial<Pick<ErrorLogFilters, "origin" | "dev" | "first">>,
): Promise<{ rows: ErrorGroupRow[]; total: number; version: string }> {
  const { data, error } = await createAdminClient().rpc("admin_error_groups", {
    _from: q.range.from,
    _to: q.range.to,
    _status: filters.status ?? undefined,
    _code: filters.code ?? undefined,
    _version: filters.latest ? APP_VERSION : undefined,
    _limit: ERROR_LOG_PAGE_SIZE,
    _offset: filters.page * ERROR_LOG_PAGE_SIZE,
    _include_dev: filters.dev ?? false,
    _origin: filters.origin ?? undefined,
    _first_version: filters.first ?? undefined,
  });
  if (error) throw new Error(`admin_error_groups: ${error.message}`);
  const rows = (data ?? []).map((row) => ({
    fingerprint: row.fingerprint,
    status: isErrorGroupStatus(row.status) ? row.status : "new",
    returnedAt: row.returned_at ?? null,
    lastCode: row.last_code,
    message: row.message,
    page: row.page,
    action: row.action ?? null,
    source: row.source,
    occurrences: row.occurrences ?? 0,
    users: row.users ?? 0,
    firstAt: row.first_at,
    lastAt: row.last_at,
    lastVersion: row.last_version ?? null,
    origins: (row.origins ?? []).filter(isErrorOrigin),
    topUser: row.top_user ?? null,
    firstVersion: row.first_version ?? null,
  }));
  return { rows, total: data?.[0]?.total ?? 0, version: APP_VERSION };
}

export type ErrorOccurrence = {
  code: string;
  createdAt: string;
  source: string;
  page: string;
  action: string | null;
  userId: string | null;
  userName: string | null;
  origin: ErrorOrigin;
  environment: string | null;
  country: string | null;
  browser: string | null;
  device: string | null;
  viewport: string | null;
  version: string | null;
  stack: string | null;
};

export type ErrorSend = {
  kind: string;
  status: string;
  createdAt: string;
  sentAt: string | null;
  recipients: number;
  /** Who it went to (the alert settings' addresses); null for e-mails sent before step 27.2. */
  to: string[] | null;
  mock: boolean;
};

export type ErrorReport = {
  id: string;
  code: string;
  status: string;
  kind: string;
  createdAt: string;
};

export type ErrorGroupDetail = {
  fingerprint: string;
  status: ErrorGroupStatus;
  returnedAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  /** What was found and done (the triage of 30.1: the cause, the commit). */
  note: string | null;
  message: string;
  occurrences: ErrorOccurrence[];
  sends: ErrorSend[];
  reports: ErrorReport[];
  /** Everyone it hit with their occurrences, and the visitors by country and device. */
  people: { userId: string | null; origin: ErrorOrigin; country: string | null; device: string | null; occurrences: number; lastAt: string }[];
  /** Name, e-mail and company of each signed-in person above. */
  directory: Map<string, ErrorPerson>;
};

/** One group: its newest occurrences, the e-mails sent about it and the bug reports with one of its codes. */
export async function loadErrorGroup(fingerprint: string, includeDev = false): Promise<ErrorGroupDetail | null> {
  const admin = createAdminClient();
  let occurrences = admin
    .from("error_events")
    .select(
      "code, created_at, source, page, action, message, user_id, browser, device, viewport, app_version, stack, origin, environment, country",
    )
    .eq("fingerprint", fingerprint)
    .order("created_at", { ascending: false })
    .limit(ERROR_OCCURRENCES);
  if (!includeDev) occurrences = occurrences.or("origin.is.null,origin.neq.dev");
  const [events, state, sends, reports, people] = await Promise.all([
    occurrences,
    admin
      .from("error_groups")
      .select("status, returned_at, updated_at, updated_by, note")
      .eq("fingerprint", fingerprint)
      .maybeSingle(),
    admin
      .from("error_alert_sends")
      .select("kind, status, created_at, sent_at, recipients, to_emails, transport")
      .eq("fingerprint", fingerprint)
      .order("created_at", { ascending: false })
      .limit(20),
    admin.rpc("admin_error_group_reports", { _fingerprint: fingerprint }),
    admin.rpc("admin_error_group_people", { _fingerprint: fingerprint, _include_dev: includeDev }),
  ]);
  if (people.error) throw new Error(`admin_error_group_people: ${people.error.message}`);
  if (events.error) throw new Error(`error_events: ${events.error.message}`);
  if (state.error) throw new Error(`error_groups: ${state.error.message}`);
  if (sends.error) throw new Error(`error_alert_sends: ${sends.error.message}`);
  if (reports.error) throw new Error(`admin_error_group_reports: ${reports.error.message}`);
  const rows = events.data ?? [];
  if (!rows.length) return null;
  const [nameOf, directory] = await Promise.all([
    peopleNamer([...rows.map((row) => row.user_id), state.data?.updated_by]),
    loadErrorPeople([...rows.map((row) => row.user_id), ...(people.data ?? []).map((row) => row.user_id)]),
  ]);
  return {
    fingerprint,
    status: isErrorGroupStatus(state.data?.status) ? state.data.status : "new",
    returnedAt: state.data?.returned_at ?? null,
    updatedAt: state.data?.updated_at ?? null,
    updatedBy: state.data?.updated_by ? nameOf(state.data.updated_by) : null,
    note: state.data?.note ?? null,
    message: rows[0]!.message,
    occurrences: rows.map((row) => ({
      code: row.code,
      createdAt: row.created_at,
      source: row.source,
      page: row.page,
      action: row.action,
      userId: row.user_id,
      userName: row.user_id ? nameOf(row.user_id) : null,
      origin: isErrorOrigin(row.origin) ? row.origin : "user",
      environment: row.environment,
      country: row.country,
      browser: row.browser,
      device: row.device,
      viewport: row.viewport,
      version: row.app_version,
      stack: stackHead(row.stack),
    })),
    sends: (sends.data ?? []).map((row) => ({
      kind: row.kind,
      status: row.status,
      createdAt: row.created_at,
      sentAt: row.sent_at,
      recipients: row.recipients,
      to: row.to_emails ?? null,
      mock: row.transport === "mock",
    })),
    reports: (reports.data ?? []).map((row) => ({
      id: row.id,
      code: row.error_code,
      status: row.status,
      kind: row.kind,
      createdAt: row.created_at,
    })),
    people: (people.data ?? []).map((row) => ({
      userId: row.user_id ?? null,
      origin: isErrorOrigin(row.origin) ? row.origin : "user",
      country: row.country ?? null,
      device: row.device ?? null,
      occurrences: row.occurrences,
      lastAt: row.last_at,
    })),
    directory,
  };
}

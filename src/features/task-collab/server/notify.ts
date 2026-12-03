import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isE2eTestAccount } from "@/features/auth/e2e-account";
import { settingsHref } from "@/features/settings/groups";
import { track } from "@/lib/analytics/track";
import { isInternalAddress, sendEmail } from "@/lib/email/resend";
import type { Database } from "@/types/database";
import {
  DEFAULT_EMAIL_PREFS,
  EMAIL_WINDOW_MINUTES,
  emailLines,
  emailModeOf,
  isTaskNotificationKind,
  planDigest,
  planInstant,
  taskPath,
  type EmailPrefs,
  type PendingNotification,
} from "../notify-logic";
import { isTaskKind, type TaskKind } from "../types";
import { taskEmail } from "./emails";

type Admin = SupabaseClient<Database>;

/**
 * The e-mails of task notifications (34.2). The database writes every
 * notification for the bell with email_state 'pending'; this sends them:
 * right after a step (dispatchTaskEmails, for the people who want them at
 * once, one e-mail per person, each task at most once in 10 minutes) and in
 * the morning (sendTaskDigests, everything still waiting). Never about one's
 * own step (the database never notifies the actor), never to addresses that
 * can not receive mail. Never throws.
 */

const COLUMNS = "id, user_id, kind, task_kind, task_id, actor_id, space_id, created_at";
const PENDING_LIMIT = 200;

function asPending(rows: readonly Record<string, unknown>[]): PendingNotification[] {
  return rows.flatMap((row) =>
    isTaskNotificationKind(row.kind) && isTaskKind(row.task_kind) && typeof row.task_id === "string"
      ? [
          {
            id: row.id as string,
            user_id: row.user_id as string,
            kind: row.kind,
            task_kind: row.task_kind,
            task_id: row.task_id,
            actor_id: (row.actor_id as string | null) ?? null,
            space_id: (row.space_id as string | null) ?? null,
            created_at: row.created_at as string,
          },
        ]
      : [],
  );
}

type Recipient = {
  email: string | null;
  locale: string | null;
  prefs: EmailPrefs;
  mailable: boolean;
};

async function recipientOf(admin: Admin, userId: string): Promise<Recipient> {
  const [{ data: settings }, { data: user }] = await Promise.all([
    admin
      .from("user_settings")
      .select("locale, task_email_mentions, task_email_other")
      .eq("user_id", userId)
      .maybeSingle(),
    admin.auth.admin.getUserById(userId),
  ]);
  const email = user.user?.email ?? null;
  return {
    email,
    locale: settings?.locale ?? null,
    prefs: {
      mentions: emailModeOf(settings?.task_email_mentions, DEFAULT_EMAIL_PREFS.mentions),
      other: emailModeOf(settings?.task_email_other, DEFAULT_EMAIL_PREFS.other),
    },
    // Our own made-up addresses have no inbox; the tests' ones go to the mock outbox.
    mailable: Boolean(email) && (!isInternalAddress(email!) || isE2eTestAccount(email!)),
  };
}

async function markSkipped(admin: Admin, ids: readonly string[]) {
  if (!ids.length) return;
  await admin
    .from("account_notifications")
    .update({ email_state: "skipped" })
    .in("id", [...ids])
    .eq("email_state", "pending");
}

/**
 * Of the waiting notifications, those whose reader still sees the task: an
 * e-mail later than the bell (the morning digest) never names a task the
 * person lost in the meantime (left the company, the milestone no longer
 * shared). The rest will not be e-mailed. Before the K34 migration all pass.
 */
async function stillVisible(
  admin: Admin,
  rows: readonly PendingNotification[],
): Promise<PendingNotification[]> {
  if (!rows.length) return [];
  const { data, error } = await admin.rpc("task_notifications_visible", {
    _ids: rows.map((row) => row.id),
  });
  if (error) return [...rows];
  const visible = new Set((data ?? []) as string[]);
  await markSkipped(
    admin,
    rows.filter((row) => !visible.has(row.id)).map((row) => row.id),
  );
  return rows.filter((row) => visible.has(row.id));
}

type TaskInfo = { title: string | null; milestoneId: string | null };

/** Titles of the tasks the lines name (the reader was told because they see them). */
async function taskInfo(
  admin: Admin,
  rows: readonly PendingNotification[],
): Promise<Map<string, TaskInfo>> {
  const ids = (kind: TaskKind) => [
    ...new Set(rows.filter((r) => r.task_kind === kind).map((r) => r.task_id)),
  ];
  const out = new Map<string, TaskInfo>();
  const [milestone, crm, owner] = await Promise.all([
    ids("milestone").length
      ? admin.from("tasks").select("id, title, milestone_id").in("id", ids("milestone"))
      : Promise.resolve({ data: [] as { id: string; title: string; milestone_id: string }[] }),
    ids("crm").length
      ? admin.from("crm_tasks").select("id, title").in("id", ids("crm"))
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    ids("owner").length
      ? admin.from("worker_tasks").select("id, title").in("id", ids("owner"))
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
  ]);
  for (const row of milestone.data ?? []) {
    out.set(`milestone:${row.id}`, { title: row.title, milestoneId: row.milestone_id });
  }
  for (const row of crm.data ?? [])
    out.set(`crm:${row.id}`, { title: row.title, milestoneId: null });
  for (const row of owner.data ?? [])
    out.set(`owner:${row.id}`, { title: row.title, milestoneId: null });
  return out;
}

async function actorNames(
  admin: Admin,
  rows: readonly PendingNotification[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const pairs = new Map<string, { space: string; actor: string }>();
  for (const row of rows) {
    if (row.actor_id && row.space_id)
      pairs.set(`${row.space_id}:${row.actor_id}`, { space: row.space_id, actor: row.actor_id });
  }
  for (const [key, pair] of pairs) {
    const { data } = await admin.rpc("space_person_name", {
      _space: pair.space,
      _user: pair.actor,
    });
    if (typeof data === "string" && data.trim()) out.set(key, data.trim());
  }
  return out;
}

async function mail(
  admin: Admin,
  recipient: Recipient & { userId: string },
  rows: readonly PendingNotification[],
  mode: "instant" | "digest",
  origin: string | null,
): Promise<boolean> {
  const [info, names] = await Promise.all([taskInfo(admin, rows), actorNames(admin, rows)]);
  const lines = emailLines(
    rows,
    (row) => info.get(`${row.task_kind}:${row.task_id}`)?.title ?? null,
    (row) =>
      row.actor_id && row.space_id ? (names.get(`${row.space_id}:${row.actor_id}`) ?? null) : null,
  ).map((line) => {
    const path = taskPath(line.taskKind, line.taskId);
    const href = !origin
      ? null
      : line.spaceId
        ? `${origin}/app/prostor/${line.spaceId}?next=${encodeURIComponent(path)}`
        : `${origin}${path}`;
    return { ...line, href };
  });
  if (!lines.length || !recipient.email) return false;
  const message = taskEmail(
    lines,
    { mode, settingsUrl: origin ? `${origin}${settingsHref("taskEmails")}` : null },
    recipient.locale,
  );
  const result = await sendEmail({
    kind: mode === "digest" ? "task_digest" : "task_notification",
    to: recipient.email,
    ...message,
  });
  if (!result.ok) {
    console.error("[tasks] e-mail failed", result.error);
    return false;
  }
  await track(
    "task_email_sent",
    {
      mode,
      lines: Math.min(lines.length, 200),
      tasks: Math.min(new Set(lines.map((line) => `${line.taskKind}:${line.taskId}`)).size, 200),
    },
    { userId: recipient.userId, admin },
  );
  return true;
}

/**
 * Right after the account's step: the e-mails of the notifications it caused
 * to the people who want them at once.
 */
export async function dispatchTaskEmails(
  admin: Admin,
  actorId: string,
  origin: string | null,
): Promise<void> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await admin
      .from("account_notifications")
      .select("user_id")
      .eq("actor_id", actorId)
      .eq("email_state", "pending")
      .gte("created_at", since)
      .limit(PENDING_LIMIT);
    if (error || !data?.length) return;
    for (const userId of new Set(data.map((row) => row.user_id))) {
      await instantFor(admin, userId, origin);
    }
  } catch (failure) {
    console.error(
      "[tasks] dispatch failed",
      failure instanceof Error ? failure.message : "unknown",
    );
  }
}

async function instantFor(admin: Admin, userId: string, origin: string | null) {
  const { data } = await admin
    .from("account_notifications")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("email_state", "pending")
    .not("task_id", "is", null)
    .order("created_at", { ascending: true })
    .limit(PENDING_LIMIT);
  const rows = await stillVisible(admin, asPending(data ?? []));
  if (!rows.length) return;
  const recipient = await recipientOf(admin, userId);
  if (!recipient.mailable) {
    await markSkipped(
      admin,
      rows.map((row) => row.id),
    );
    return;
  }
  const plan = planInstant(rows, recipient.prefs);
  await markSkipped(admin, plan.skip);
  const claimed: string[] = [];
  for (const [key, ids] of plan.instant) {
    const [taskKind, taskId] = key.split(":") as [TaskKind, string];
    const { data: got } = await admin.rpc("task_email_claim", {
      _user: userId,
      _task_kind: taskKind,
      _task_id: taskId,
      _ids: ids,
      _window_minutes: EMAIL_WINDOW_MINUTES,
    });
    claimed.push(...((got as string[] | null) ?? []));
  }
  if (!claimed.length) return;
  const sent = await mail(
    admin,
    { ...recipient, userId },
    rows.filter((row) => claimed.includes(row.id)),
    "instant",
    origin,
  );
  if (!sent) await admin.rpc("task_email_release", { _ids: claimed });
}

/** The daily cron: "due tomorrow" and "overdue", then one morning e-mail per person. */
export async function sendTaskDigests(
  admin: Admin,
  origin: string | null,
  limits: { people: number } = { people: 300 },
): Promise<{ deadlines: number; people: number; sent: number }> {
  const { data: deadlines, error } = await admin.rpc("task_deadline_notifications");
  if (error) throw error;
  // Waiting longer than the instant window: nothing else will pick it up.
  const before = new Date(Date.now() - EMAIL_WINDOW_MINUTES * 60 * 1000).toISOString();
  const { data, error: pendingError } = await admin
    .from("account_notifications")
    .select(COLUMNS)
    .eq("email_state", "pending")
    .not("task_id", "is", null)
    .lt("created_at", before)
    .order("created_at", { ascending: true })
    .limit(5000);
  if (pendingError) throw pendingError;
  const byUser = new Map<string, PendingNotification[]>();
  for (const row of asPending(data ?? [])) {
    byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row]);
  }
  let people = 0;
  let sent = 0;
  for (const [userId, waiting] of byUser) {
    if (people >= limits.people) break;
    people += 1;
    try {
      const rows = await stillVisible(admin, waiting);
      if (!rows.length) continue;
      const recipient = await recipientOf(admin, userId);
      if (!recipient.mailable) {
        await markSkipped(
          admin,
          rows.map((row) => row.id),
        );
        continue;
      }
      const plan = planDigest(rows, recipient.prefs);
      await markSkipped(admin, plan.skip);
      if (!plan.send.length) continue;
      const { data: claimed } = await admin.rpc("task_email_digest_claim", {
        _user: userId,
        _ids: plan.send,
      });
      const ids = (claimed as string[] | null) ?? [];
      if (!ids.length) continue;
      const ok = await mail(
        admin,
        { ...recipient, userId },
        rows.filter((row) => ids.includes(row.id)),
        "digest",
        origin,
      );
      if (ok) sent += 1;
      else await admin.rpc("task_email_release", { _ids: ids });
    } catch (failure) {
      console.error(
        "[tasks] digest failed",
        failure instanceof Error ? failure.message : "unknown",
      );
    }
  }
  return { deadlines: deadlines ?? 0, people, sent };
}

/** Files no row lists any more and leftovers of tasks gone for good. */
export async function sweepTaskFiles(admin: Admin): Promise<{ files: number; rows: number }> {
  const { data } = await admin.rpc("task_orphan_files", { _limit: 200 });
  const paths = (data ?? []).map((row) => row.path);
  if (paths.length) {
    const { error } = await admin.storage.from("task-files").remove(paths);
    if (error) console.error("[tasks] sweeping files failed", error.message);
  }
  const { data: rows } = await admin.rpc("purge_task_leftovers");
  return { files: paths.length, rows: rows ?? 0 };
}

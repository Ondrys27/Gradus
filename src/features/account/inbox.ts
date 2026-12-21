"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RuleDefinition } from "@/features/workers/rewards/definition";
import { parseRule } from "@/features/workers/rewards/rules";
import {
  grantsFromRows,
  type GrantRow,
  type PermissionGrants,
} from "@/features/workers/permissions-catalog";
import {
  leaveCompany,
  respondToInvite,
  type InviteErrorCode,
} from "@/features/workers/server/invites";
import { bookingAppPath } from "@/features/scheduler/booking/paths";
import { SCHEDULER_PATH } from "@/features/scheduler/types";
import {
  SECTION_PATH,
  isRequestableSection,
} from "@/features/workers/access-request/sections";
import { COMPANY_PATH } from "@/lib/routes";
import {
  TASK_NOTIFICATION_KINDS,
  isTaskNotificationKind,
  taskPath,
  type TaskNotificationKind,
} from "@/features/task-collab/notify-logic";
import { isTaskKind, type TaskKind } from "@/features/task-collab/types";
import { createClient } from "@/lib/supabase/client";
import { useSession } from "./queries";

/**
 * What waits for the account across companies (step 22.5): invites into other
 * companies (my_worker_invites) and what the owner hears about their people
 * (account_notifications). Read with the account's own client, in any space;
 * the bell in the top bar and the invites page share it.
 */

/** Notifications kept on screen; older ones only age out. */
const NOTIFICATIONS_LIMIT = 20;
/** The bell checks again this often while the app is open (and on focus). */
const INBOX_REFRESH_MS = 60_000;

export type PendingInvite = {
  id: string;
  spaceId: string;
  companyName: string | null;
  logoUrl: string | null;
  ownerName: string | null;
  jobTitle: string | null;
  grants: PermissionGrants;
  /** The rules of the plan the owner set for this person, in its currency. */
  /** The person's rules with the names of the tables and stages they point at (the invitee has no access to them yet). */
  rewards: Array<{ definition: RuleDefinition; currency: string; names: Record<string, string> }>;
  expiresAt: string;
  createdAt: string;
};

export type AccountNotification = {
  id: string;
  kind:
    | "invite_accepted"
    | "invite_declined"
    | "worker_left"
    | "invite_requested"
    /** A note or a folder shared with the account (28.3). */
    | "note_shared"
    /** A departing worker's shared notes stay with the company, now the owner's. */
    | "notes_transferred"
    /** Calendar sharing (30.3): a share, a request and its answer, an invite to a meeting. */
    | "calendar_shared"
    | "calendar_share_requested"
    | "calendar_share_approved"
    | "calendar_share_declined"
    | "calendar_invite"
    /** A colleague booked the account a meeting from a call (30.4). */
    | "booking_scheduled"
    /** A worker asks the owner for a section; the owner opened one to the worker (32.1). */
    | "access_requested"
    | "access_granted"
    /** A colleague mentioned the account in a deal's history (33.1). */
    | "deal_mention"
    /** Contacts given to the account, one per batch with the count (36.1). */
    | "contacts_assigned"
    /** The client opened, accepted or declined an offer of the account's deal (36.4). */
    | "offer_viewed"
    | "offer_accepted"
    | "offer_declined"
    /** Tasks of every kind (34.2): assignment, thread, due dates, relays. */
    | TaskNotificationKind;
  workerId: string | null;
  workerName: string | null;
  createdAt: string;
  read: boolean;
  /** Note notifications: the space, the note or folder, who did it and its title (while reachable). */
  spaceId?: string | null;
  noteId?: string | null;
  folderId?: string | null;
  actorName?: string | null;
  title?: string | null;
  itemCount?: number | null;
  /** Calendar notifications: the request, the meeting, the level (30.3). */
  calendarRequestId?: string | null;
  eventId?: string | null;
  eventStartsAt?: string | null;
  shareLevel?: string | null;
  requestStatus?: string | null;
  /** The meeting booked for the account (30.4). */
  bookingId?: string | null;
  /** The section asked for or opened (32.1). */
  section?: string | null;
  /** The deal of a mention (33.1); its title in `title` while the account sees it. */
  dealId?: string | null;
  /** The offer's number of an offer notification (36.4), while the account sees its deal. */
  offerNumber?: string | null;
  /** The task of a task notification (34.2); its title in `title` while the account sees it. */
  taskKind?: TaskKind | null;
  taskId?: string | null;
  milestoneId?: string | null;
};

export type Inbox = { invites: PendingInvite[]; notifications: AccountNotification[] };

export const inboxKeys = {
  all: (userId: string) => ["account", userId, "inbox"] as const,
};

export class InboxActionError extends Error {
  constructor(readonly code: InviteErrorCode) {
    super(code);
  }
}

const KINDS = new Set([
  "invite_accepted",
  "invite_declined",
  "worker_left",
  "invite_requested",
  "note_shared",
  "notes_transferred",
  "calendar_shared",
  "calendar_share_requested",
  "calendar_share_approved",
  "calendar_share_declined",
  "calendar_invite",
  "booking_scheduled",
  "access_requested",
  "access_granted",
  "deal_mention",
  "contacts_assigned",
  "offer_viewed",
  "offer_accepted",
  "offer_declined",
  ...TASK_NOTIFICATION_KINDS,
]);

const OFFER_KINDS = new Set(["offer_viewed", "offer_accepted", "offer_declined"]);

export function isOfferNotification(kind: AccountNotification["kind"]): boolean {
  return OFFER_KINDS.has(kind);
}

const CALENDAR_KINDS = new Set([
  "calendar_shared",
  "calendar_share_requested",
  "calendar_share_approved",
  "calendar_share_declined",
  "calendar_invite",
]);

export function isCalendarNotification(kind: AccountNotification["kind"]): boolean {
  return CALENDAR_KINDS.has(kind);
}

/** Where a calendar notification leads, through its company when that is not the open one. */
export function calendarNotificationHref(
  note: Pick<AccountNotification, "kind" | "spaceId" | "calendarRequestId" | "eventId">,
  activeSpace: string,
): string {
  const path =
    note.kind === "calendar_share_requested" && note.calendarRequestId
      ? `/app/kalendar?shareRequest=${encodeURIComponent(note.calendarRequestId)}`
      : note.kind === "calendar_invite" && note.eventId
        ? `/app/kalendar?event=${encodeURIComponent(note.eventId)}`
        : note.kind === "calendar_share_declined"
          ? "/app/nastaveni/kalendar?focus=settings-calendar-sharing"
          : "/app/kalendar";
  if (!note.spaceId || note.spaceId === activeSpace) return path;
  return `/app/prostor/${encodeURIComponent(note.spaceId)}?next=${encodeURIComponent(path)}`;
}

/** Where a notification about access leads (32.1): the owner to the person's rights, the worker into the section. */
export function accessNotificationHref(
  note: Pick<AccountNotification, "kind" | "spaceId" | "workerId" | "section">,
  activeSpace: string,
): string {
  const section = isRequestableSection(note.section) ? note.section : null;
  if (note.kind === "access_requested") {
    const query = new URLSearchParams();
    if (note.workerId) {
      query.set("worker", note.workerId);
      query.set("wtab", "rights");
    }
    if (section) query.set("grant", section);
    const search = query.toString();
    return search ? `${COMPANY_PATH}?${search}` : COMPANY_PATH;
  }
  const path = section ? SECTION_PATH[section] : "/app";
  if (!note.spaceId || note.spaceId === activeSpace) return path;
  return `/app/prostor/${encodeURIComponent(note.spaceId)}?next=${encodeURIComponent(path)}`;
}

/** Where "booked you a meeting" leads: the booking in the scheduler, through its company. */
export function bookingNotificationHref(
  note: Pick<AccountNotification, "spaceId" | "bookingId">,
  activeSpace: string,
): string {
  const path = note.bookingId ? bookingAppPath(note.bookingId) : SCHEDULER_PATH;
  if (!note.spaceId || note.spaceId === activeSpace) return path;
  return `/app/prostor/${encodeURIComponent(note.spaceId)}?next=${encodeURIComponent(path)}`;
}

/** Where "contacts were given to you" leads: the contacts, through their company. */
export function contactsNotificationHref(note: Pick<AccountNotification, "spaceId">, activeSpace: string): string {
  const path = "/app/kontakty";
  if (!note.spaceId || note.spaceId === activeSpace) return path;
  return `/app/prostor/${encodeURIComponent(note.spaceId)}?next=${encodeURIComponent(path)}`;
}

/** Where a mention in a deal's history leads: the deal, through its company when that is not the open one. */
export function dealNotificationHref(
  note: Pick<AccountNotification, "spaceId" | "dealId">,
  activeSpace: string,
): string {
  const path = note.dealId
    ? `/app/pipeline?deal=${encodeURIComponent(note.dealId)}`
    : "/app/pipeline";
  if (!note.spaceId || note.spaceId === activeSpace) return path;
  return `/app/prostor/${encodeURIComponent(note.spaceId)}?next=${encodeURIComponent(path)}`;
}

export function isTaskNotification(kind: AccountNotification["kind"]): boolean {
  return isTaskNotificationKind(kind);
}

/** Where a task notification leads: the task, through its company when that is not the open one. */
export function taskNotificationHref(
  note: Pick<AccountNotification, "spaceId" | "taskKind" | "taskId" | "milestoneId">,
  activeSpace: string,
): string {
  const path = note.taskKind && note.taskId ? taskPath(note.taskKind, note.taskId) : "/app/ukoly-crm";
  if (!note.spaceId || note.spaceId === activeSpace) return path;
  return `/app/prostor/${encodeURIComponent(note.spaceId)}?next=${encodeURIComponent(path)}`;
}

/** Where a notification of notes leads: the note or folder, through its company when that is not the open one. */
export function noteNotificationHref(
  note: Pick<AccountNotification, "spaceId" | "noteId" | "folderId">,
  activeSpace: string,
): string {
  const query = new URLSearchParams();
  if (note.folderId) query.set("folder", note.folderId);
  if (note.noteId) query.set("note", note.noteId);
  const search = query.toString();
  const path = search ? `/app/poznamky?${search}` : "/app/poznamky";
  if (!note.spaceId || note.spaceId === activeSpace) return path;
  return `/app/prostor/${encodeURIComponent(note.spaceId)}?next=${encodeURIComponent(path)}`;
}

function asRows<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function useInbox() {
  const { user } = useSession();
  return useQuery({
    queryKey: inboxKeys.all(user.id),
    refetchInterval: INBOX_REFRESH_MS,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<Inbox> => {
      const supabase = createClient();
      const [invites, notes] = await Promise.all([
        supabase.rpc("my_worker_invites"),
        supabase
          .from("account_notifications")
          .select(
            "id, kind, worker_id, created_at, read_at, space_id, note_id, folder_id, item_count, calendar_request_id, event_id, share_level, booking_id, section, deal_id, task_kind, task_id",
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(NOTIFICATIONS_LIMIT),
      ]);
      if (invites.error) throw invites.error;
      if (notes.error) throw notes.error;
      // Who shared what: names and titles only while the account still reaches them.
      const noteIds = notes.data
        .filter((note) => note.kind === "note_shared" || note.kind === "notes_transferred")
        .map((note) => note.id);
      const labels = new Map<string, { actor: string | null; title: string | null }>();
      if (noteIds.length) {
        const { data, error } = await supabase.rpc("note_notification_labels", { _ids: noteIds });
        if (error) throw error;
        for (const row of data ?? []) {
          labels.set(row.id, { actor: row.actor_name || null, title: row.title ?? null });
        }
      }
      // Calendar sharing: who asked or shared, the meeting's title while the account is invited.
      const calendarIds = notes.data
        .filter((note) => CALENDAR_KINDS.has(note.kind))
        .map((note) => note.id);
      const calendarLabels = new Map<
        string,
        {
          actor: string | null;
          title: string | null;
          startsAt: string | null;
          status: string | null;
        }
      >();
      if (calendarIds.length) {
        const { data, error } = await supabase.rpc("calendar_notification_labels", {
          _ids: calendarIds,
        });
        if (error) throw error;
        for (const row of data ?? []) {
          calendarLabels.set(row.id, {
            actor: row.actor_name || null,
            title: row.event_title ?? null,
            startsAt: row.event_starts_at ?? null,
            status: row.request_status ?? null,
          });
        }
      }
      // Meetings colleagues booked for the account: who, with whom, when (30.4).
      const bookingIds = notes.data
        .filter((note) => note.kind === "booking_scheduled")
        .map((note) => note.id);
      const bookingLabels = new Map<
        string,
        { actor: string | null; guest: string | null; startsAt: string | null }
      >();
      if (bookingIds.length) {
        const { data, error } = await supabase.rpc("booking_notification_labels", {
          _ids: bookingIds,
        });
        if (error) throw error;
        for (const row of data ?? []) {
          bookingLabels.set(row.id, {
            actor: row.actor_name || null,
            guest: row.guest_name ?? null,
            startsAt: row.starts_at ?? null,
          });
        }
      }
      // Mentions in a deal's history: who wrote it and the deal, while the account sees it (33.1).
      const dealIds = notes.data
        .filter((note) => note.kind === "deal_mention")
        .map((note) => note.id);
      const dealLabels = new Map<string, { actor: string | null; title: string | null }>();
      if (dealIds.length) {
        const { data, error } = await supabase.rpc("deal_notification_labels", { _ids: dealIds });
        if (error) throw error;
        for (const row of data ?? []) {
          dealLabels.set(row.id, { actor: row.actor_name || null, title: row.deal_title ?? null });
        }
      }
      // Offers (36.4): the deal's title, the offer's number and the client, while the account sees the deal.
      const offerIds = notes.data.filter((note) => OFFER_KINDS.has(note.kind)).map((note) => note.id);
      const offerLabels = new Map<string, { title: string | null; number: string | null; client: string | null }>();
      if (offerIds.length) {
        const { data, error } = await supabase.rpc("offer_notification_labels", { _ids: offerIds });
        if (error) throw error;
        for (const row of data ?? []) {
          offerLabels.set(row.id, {
            title: row.deal_title ?? null,
            number: row.offer_number ?? null,
            client: row.client_name ?? null,
          });
        }
      }
      // Tasks (34.2): who did it, the task's title and milestone, while the account sees it.
      const taskIds = notes.data
        .filter((note) => isTaskNotificationKind(note.kind))
        .map((note) => note.id);
      const taskLabels = new Map<
        string,
        { actor: string | null; title: string | null; milestone: string | null }
      >();
      if (taskIds.length) {
        const { data, error } = await supabase.rpc("task_notification_labels", { _ids: taskIds });
        if (error) throw error;
        for (const row of data ?? []) {
          taskLabels.set(row.id, {
            actor: row.actor_name || null,
            title: row.task_title ?? null,
            milestone: row.milestone_id ?? null,
          });
        }
      }
      // The people the notifications are about are the account's own workers.
      const workerIds = [
        ...new Set(notes.data.flatMap((note) => (note.worker_id ? [note.worker_id] : []))),
      ];
      const names = new Map<string, string>();
      if (workerIds.length) {
        const { data, error } = await supabase
          .from("workers")
          .select("id, name")
          .eq("owner_id", user.id)
          .in("id", workerIds);
        if (error) throw error;
        for (const worker of data) names.set(worker.id, worker.name);
      }
      return {
        invites: (invites.data ?? []).map((row) => ({
          id: row.invite_id,
          spaceId: row.space_id,
          companyName: row.company_name?.trim() || null,
          logoUrl: row.logo_url || null,
          ownerName: row.owner_name?.trim() || null,
          jobTitle: row.job_title?.trim() || null,
          grants: grantsFromRows(asRows<GrantRow>(row.grants)),
          rewards: asRows<Record<string, unknown>>(row.rewards).flatMap((rule) => {
            // Only the shape of a rule; the plan's id and position are not in the invite.
            const parsed = parseRule({
              ...rule,
              id: "",
              plan_id: "",
              worker_id: "",
              cap_per_period: rule.cap ?? null,
              active: true,
              position: 0,
            });
            const names =
              rule.names && typeof rule.names === "object"
                ? (rule.names as Record<string, string>)
                : {};
            return parsed && typeof rule.currency === "string"
              ? [{ definition: parsed.definition, currency: rule.currency, names }]
              : [];
          }),
          expiresAt: row.expires_at,
          createdAt: row.created_at,
        })),
        notifications: notes.data.flatMap((note) =>
          KINDS.has(note.kind)
            ? [
                {
                  id: note.id,
                  kind: note.kind as AccountNotification["kind"],
                  workerId: note.worker_id,
                  workerName: note.worker_id ? (names.get(note.worker_id) ?? null) : null,
                  createdAt: note.created_at,
                  read: Boolean(note.read_at),
                  spaceId: note.space_id ?? null,
                  noteId: note.note_id ?? null,
                  folderId: note.folder_id ?? null,
                  actorName:
                    labels.get(note.id)?.actor ??
                    calendarLabels.get(note.id)?.actor ??
                    bookingLabels.get(note.id)?.actor ??
                    dealLabels.get(note.id)?.actor ??
                    taskLabels.get(note.id)?.actor ??
                    offerLabels.get(note.id)?.client ??
                    null,
                  title:
                    labels.get(note.id)?.title ??
                    calendarLabels.get(note.id)?.title ??
                    bookingLabels.get(note.id)?.guest ??
                    dealLabels.get(note.id)?.title ??
                    taskLabels.get(note.id)?.title ??
                    offerLabels.get(note.id)?.title ??
                    null,
                  offerNumber: offerLabels.get(note.id)?.number ?? null,
                  itemCount: note.item_count ?? null,
                  calendarRequestId: note.calendar_request_id ?? null,
                  eventId: note.event_id ?? null,
                  eventStartsAt:
                    calendarLabels.get(note.id)?.startsAt ??
                    bookingLabels.get(note.id)?.startsAt ??
                    null,
                  bookingId: note.booking_id ?? null,
                  section: note.section ?? null,
                  dealId: note.deal_id ?? null,
                  taskKind: isTaskKind(note.task_kind) ? note.task_kind : null,
                  taskId: note.task_id ?? null,
                  milestoneId: taskLabels.get(note.id)?.milestone ?? null,
                  shareLevel: note.share_level ?? null,
                  requestStatus: calendarLabels.get(note.id)?.status ?? null,
                },
              ]
            : [],
        ),
      };
    },
  });
}

/** "Novák s.r.o. · Václav Novák", or whichever of the two is known; null for neither. */
export function inviterName(
  invite: Pick<PendingInvite, "companyName" | "ownerName">,
): string | null {
  const parts = [invite.companyName, invite.ownerName].filter((part): part is string =>
    Boolean(part),
  );
  return [...new Set(parts)].join(" · ") || null;
}

/** How many things the bell counts: open invites and unread notifications. */
export function inboxCount(inbox: Inbox | undefined): number {
  if (!inbox) return 0;
  return inbox.invites.length + inbox.notifications.filter((note) => !note.read).length;
}

export function useMarkInboxRead() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await createClient().rpc("account_notifications_read");
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.setQueryData<Inbox>(inboxKeys.all(user.id), (inbox) =>
        inbox
          ? {
              ...inbox,
              notifications: inbox.notifications.map((note) => ({ ...note, read: true })),
            }
          : inbox,
      ),
  });
}

/** Accept or decline an invite; the company's space comes back. */
export function useRespondInvite() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { inviteId: string; accept: boolean }) => {
      const result = await respondToInvite(input);
      if (!result.ok) throw new InboxActionError(result.error);
      return result.data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: inboxKeys.all(user.id) }),
  });
}

/** Leave a company; the owner hears it. */
export function useLeaveCompany() {
  return useMutation({
    mutationFn: async (spaceId: string) => {
      const result = await leaveCompany(spaceId);
      if (!result.ok) throw new InboxActionError(result.error);
    },
  });
}

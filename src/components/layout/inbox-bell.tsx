"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Menu } from "@base-ui/react/menu";
import {
  AtSignIcon,
  BellIcon,
  CircleCheckIcon,
  ContactRoundIcon,
  ClipboardCheckIcon,
  EyeIcon,
  FileCheckIcon,
  FileXIcon,
  ClockAlertIcon,
  LockIcon,
  LockOpenIcon,
  MessageSquareTextIcon,
  UserRoundPlusIcon,
  CalendarCheckIcon,
  CalendarClockIcon,
  CalendarHeartIcon,
  CalendarPlusIcon,
  CalendarXIcon,
  FolderInputIcon,
  KeyRoundIcon,
  LogOutIcon,
  MailPlusIcon,
  MailQuestionIcon,
  NotebookPenIcon,
  UserCheckIcon,
  UserXIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  accessNotificationHref,
  bookingNotificationHref,
  dealNotificationHref,
  calendarNotificationHref,
  isTaskNotification,
  taskNotificationHref,
  inboxCount,
  inviterName,
  isCalendarNotification,
  isOfferNotification,
  contactsNotificationHref,
  noteNotificationHref,
  useInbox,
  useMarkInboxRead,
  type AccountNotification,
} from "@/features/account/inbox";
import { useSession } from "@/features/account/queries";
import { openInSpaceHref } from "@/features/account/all-spaces/logic";
import { useSpaceFilter } from "@/features/account/all-spaces/queries";
import { SpaceChip } from "@/features/account/all-spaces/space-chip";
import { useCloseOnErrorScreen } from "@/features/errors/error-screen-state";
import { formatDate, formatNumber, formatSlotMoment } from "@/lib/format";
import { COMPANY_PATH, INVITES_PATH } from "@/lib/routes";
import { useFormatSettings } from "@/lib/use-format-settings";
import { sectionNavKey } from "@/features/workers/access-summary";
import type { GrantSection } from "@/features/workers/permissions-catalog";
import { cn } from "@/lib/utils";

const NOTE_ICON: Record<AccountNotification["kind"], typeof BellIcon> = {
  invite_accepted: UserCheckIcon,
  invite_declined: UserXIcon,
  worker_left: LogOutIcon,
  invite_requested: MailQuestionIcon,
  note_shared: NotebookPenIcon,
  notes_transferred: FolderInputIcon,
  calendar_shared: CalendarCheckIcon,
  calendar_share_requested: CalendarHeartIcon,
  calendar_share_approved: CalendarCheckIcon,
  calendar_share_declined: CalendarXIcon,
  calendar_invite: CalendarPlusIcon,
  booking_scheduled: CalendarClockIcon,
  access_requested: KeyRoundIcon,
  access_granted: KeyRoundIcon,
  deal_mention: AtSignIcon,
  contacts_assigned: ContactRoundIcon,
  offer_viewed: EyeIcon,
  offer_accepted: FileCheckIcon,
  offer_declined: FileXIcon,
  task_assigned: UserRoundPlusIcon,
  task_comment: MessageSquareTextIcon,
  task_mention: AtSignIcon,
  task_due_changed: CalendarClockIcon,
  task_due_soon: CalendarClockIcon,
  task_overdue: ClockAlertIcon,
  task_review: ClipboardCheckIcon,
  task_review_resolved: CircleCheckIcon,
  task_unblocked: LockOpenIcon,
  task_blocked: LockIcon,
};

/** Where a notification leads; through its company when that is not `activeSpace`. */
function hrefFor(note: AccountNotification, activeSpace: string): string {
  const aboutNotes = note.kind === "note_shared" || note.kind === "notes_transferred";
  if (note.kind === "contacts_assigned") return contactsNotificationHref(note, activeSpace);
  if (isTaskNotification(note.kind)) return taskNotificationHref(note, activeSpace);
  if (note.kind === "deal_mention" || isOfferNotification(note.kind)) {
    return dealNotificationHref(note, activeSpace);
  }
  if (note.kind === "access_requested" || note.kind === "access_granted") {
    return accessNotificationHref(note, activeSpace);
  }
  if (note.kind === "booking_scheduled") return bookingNotificationHref(note, activeSpace);
  if (isCalendarNotification(note.kind)) return calendarNotificationHref(note, activeSpace);
  if (aboutNotes) {
    return noteNotificationHref(
      note.kind === "notes_transferred" ? { spaceId: note.spaceId } : note,
      activeSpace,
    );
  }
  return note.workerId ? `${COMPANY_PATH}?worker=${note.workerId}` : COMPANY_PATH;
}

const itemClass =
  "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-3 py-2 text-sm text-ink-soft outline-none select-none data-highlighted:bg-surface-hover data-highlighted:text-ink";

/**
 * Top right: invites into other companies and what the owner hears about
 * their people (accepted, declined, left). The badge counts open invites and
 * unread notifications; opening the bell marks the notifications read.
 */
export function InboxBell({ className }: { className?: string }) {
  const t = useTranslations("inbox");
  const tLevels = useTranslations("calendar.sharing.levels");
  const settings = useFormatSettings();
  const locale = useLocale();
  const { spaceId, spaces, user, allSpaces } = useSession();
  // "All companies" (36.6): each notification with its company, the filter applied, opened in its company.
  const all = Boolean(allSpaces);
  const { isShown } = useSpaceFilter();
  const tNav = useTranslations("nav");
  const tPermissions = useTranslations("workers.permissions");
  const sectionName = (section: string | null | undefined) =>
    !section
      ? ""
      : section === "invoices"
        ? tPermissions("sections.invoices")
        : tNav(sectionNavKey(section as GrantSection) as "dashboard");
  const inbox = useInbox();
  const markRead = useMarkInboxRead();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useCloseOnErrorScreen(close);
  const invites = inbox.data?.invites ?? [];
  const notes = (inbox.data?.notifications ?? []).filter(
    (note) => !all || isShown(note.spaceId ?? user.id),
  );
  const count = inboxCount(inbox.data && { invites, notifications: notes });
  const unread = notes.some((note) => !note.read);

  function change(next: boolean) {
    setOpen(next);
    // Seen once the list was open; the next poll keeps it that way.
    if (!next && unread && !markRead.isPending) markRead.mutate();
  }

  return (
    <Menu.Root open={open} onOpenChange={change}>
      <Menu.Trigger
        data-showcase-hide=""
        aria-label={
          count ? t("openCount", { count, shown: formatNumber(count, {}, settings) }) : t("open")
        }
        data-testid="inbox-bell"
        className={cn(
          "relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface/60 text-ink-soft outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 mouse:size-9",
          className,
        )}
      >
        <BellIcon aria-hidden className="size-4.5" />
        {count > 0 && (
          <span
            aria-hidden
            data-testid="inbox-count"
            className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-pink px-1 text-[11px] font-bold text-canvas tabular-nums"
          >
            {count > 9 ? "9+" : formatNumber(count, {}, settings)}
          </span>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-popover">
          <Menu.Popup
            className={cn(
              "max-h-[min(70vh,28rem)] w-[min(calc(100vw-24px),22rem)] origin-(--transform-origin) overflow-y-auto rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none",
              "transition-[opacity,scale] duration-(--motion-fast) data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
            )}
          >
            <p className="micro-label px-3 py-1.5">{t("title")}</p>
            {invites.length === 0 && notes.length === 0 && (
              <p className="px-3 py-3 text-sm text-ink-muted">{t("empty")}</p>
            )}
            {invites.map((invite) => (
              <Menu.LinkItem
                key={invite.id}
                closeOnClick
                className={itemClass}
                render={<Link href={INVITES_PATH} prefetch={false} />}
                data-testid="inbox-invite"
              >
                <MailPlusIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-violet" />
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium text-ink">
                    {t("invite", { who: inviterName(invite) ?? t("someone") })}
                  </span>
                  <span className="text-xs text-ink-muted">{t("inviteHint")}</span>
                </span>
              </Menu.LinkItem>
            ))}
            {notes.map((note) => {
              const Icon = NOTE_ICON[note.kind];
              const aboutNotes = note.kind === "note_shared" || note.kind === "notes_transferred";
              const aboutCalendar = isCalendarNotification(note.kind);
              const who = note.actorName ?? note.workerName ?? t("someone");
              const level =
                note.shareLevel === "busy" ||
                note.shareLevel === "read" ||
                note.shareLevel === "write"
                  ? tLevels(note.shareLevel)
                  : "";
              const aboutBooking = note.kind === "booking_scheduled";
              const aboutDeal = note.kind === "deal_mention";
              const aboutOffer = isOfferNotification(note.kind);
              const aboutContacts = note.kind === "contacts_assigned";
              const aboutTask = isTaskNotification(note.kind);
              const aboutAccess =
                note.kind === "access_requested" || note.kind === "access_granted";
              const company =
                spaces.find((space) => space.spaceId === note.spaceId)?.companyName ??
                spaces.find((space) => space.spaceId === note.spaceId)?.ownerName ??
                t("someone");
              const text = aboutOffer
                ? note.title
                  ? t(`offer.${note.kind}`, {
                      client: note.actorName ?? t("offer.client"),
                      number: note.offerNumber ?? "",
                      title: note.title,
                    })
                  : t("offer.gone")
                : aboutContacts
                ? t("contacts.contacts_assigned", {
                    company,
                    count: note.itemCount ?? 0,
                    shown: formatNumber(note.itemCount ?? 0, {}, settings),
                  })
                : aboutTask
                ? note.title
                  ? t(`tasks.${note.kind}`, { name: who, title: note.title })
                  : t("tasks.gone", { name: who })
                : aboutDeal
                ? note.title
                  ? t("deal.deal_mention", { name: who, title: note.title })
                  : t("deal.deal_mention_gone", { name: who })
                : aboutAccess
                ? note.kind === "access_requested"
                  ? t("access.access_requested", {
                      name: note.workerName ?? t("someone"),
                      section: sectionName(note.section),
                    })
                  : t("access.access_granted", { company, section: sectionName(note.section) })
                : aboutBooking
                ? note.title
                  ? t("booking.booking_scheduled", {
                      name: who,
                      guest: note.title,
                      when: note.eventStartsAt
                        ? formatSlotMoment(new Date(note.eventStartsAt), settings, locale)
                        : "",
                    })
                  : t("booking.booking_scheduled_gone", { name: who })
                : aboutCalendar
                  ? note.kind === "calendar_invite"
                    ? note.title
                      ? t("calendar.calendar_invite", { name: who, title: note.title })
                      : t("calendar.calendar_invite_gone", { name: who })
                    : note.kind === "calendar_share_requested" &&
                        note.requestStatus &&
                        note.requestStatus !== "pending"
                      ? t("calendar.calendar_share_requested_done", { name: who })
                      : t(`calendar.${note.kind}`, { name: who, level })
                  : note.kind === "note_shared"
                    ? note.folderId
                      ? t("notes.folder_shared", { name: who, title: note.title ?? "…" })
                      : note.title
                        ? t("notes.note_shared", { name: who, title: note.title })
                        : t("notes.note_shared_untitled", { name: who })
                    : note.kind === "notes_transferred"
                      ? t("notes.notes_transferred", {
                          name: note.workerName ?? who,
                          count: note.itemCount ?? 0,
                        })
                      : t(`notes.${note.kind}`, { name: note.workerName ?? t("someone") });
              return (
                <Menu.LinkItem
                  key={note.id}
                  closeOnClick
                  className={itemClass}
                  render={
                    <Link
                      href={
                        all
                          ? openInSpaceHref(note.spaceId ?? user.id, hrefFor(note, note.spaceId ?? user.id))
                          : hrefFor(note, spaceId)
                      }
                      prefetch={false}
                    />
                  }
                  data-testid="inbox-notification"
                  data-kind={note.kind}
                >
                  <Icon
                    aria-hidden
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      note.kind === "invite_accepted" ||
                        note.kind === "calendar_share_approved" ||
                        note.kind === "access_granted"
                        ? "text-green"
                        : note.kind === "access_requested"
                          ? "text-gold"
                        : aboutNotes || aboutCalendar || aboutBooking
                          ? "text-teal"
                          : aboutDeal || aboutContacts
                            ? "text-violet"
                          : note.kind === "task_overdue"
                            ? "text-pink"
                          : note.kind === "task_unblocked" || note.kind === "task_review_resolved"
                            ? "text-green"
                          : aboutTask
                            ? "text-violet"
                          : "text-ink-muted",
                    )}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className={cn(note.read ? "text-ink-soft" : "font-medium text-ink")}>
                      {text}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      {formatDate(new Date(note.createdAt), settings)}
                      {all && <SpaceChip spaceId={note.spaceId ?? user.id} />}
                    </span>
                  </span>
                </Menu.LinkItem>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

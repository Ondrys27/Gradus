"use client";

import { useMemo, useState } from "react";
import { ViaBadge } from "@/features/task-collab/via-badge";
import { Menu } from "@base-ui/react/menu";
import { EllipsisIcon, FileIcon, ImageIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/avatar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useSession } from "@/features/account/queries";
import { useWorkspace } from "@/features/account/workspace-queries";
import { ACTIVITY_ICONS } from "@/features/contacts/activity-panel";
import { dayMoment } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { cn } from "@/lib/utils";
import type { DealActivity } from "../types";
import { DealEntryComposer, type ComposerPayload } from "./composer";
import { ENTRY_COLLAPSE_LINES, canManageEntry, entryFiles, isEntryType } from "./entries";
import { decodeEntry, plainEntry, visualLines } from "./entry-text";
import { EntryTextView } from "./entry-text-view";
import {
  DealEntryFailure,
  useDeleteDealEntry,
  useEditDealEntry,
  useOpenEntryFile,
} from "./queries";

export type EntryNames = {
  person: (userId: string) => string | null;
  avatar: (userId: string) => string | null;
  contact: (contactId: string) => string | null;
};

/**
 * One entry somebody wrote, as the timeline shows it (33.1): the text is the
 * main thing, with the author's photo and when it happened ("today 14:32",
 * the exact moment on hover), "edited" with its time. A long one folds to six
 * lines. Its author and the owner change it in place or move it to the trash.
 */
export function DealEntryItem({
  entry,
  dealId,
  spaceId,
  canWrite,
  names,
  last,
  now,
}: {
  entry: DealActivity;
  dealId: string;
  spaceId: string;
  canWrite: boolean;
  names: EntryNames;
  last: boolean;
  now: Date;
}) {
  const t = useTranslations("pipeline.history");
  const tTypes = useTranslations("contacts.activity.types");
  const settings = useFormatSettings();
  const { user } = useSession();
  const workspace = useWorkspace();
  const edit = useEditDealEntry(dealId);
  const remove = useDeleteDealEntry(dealId);
  const openFile = useOpenEntryFile();
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const text = entry.content ?? "";
  const files = entryFiles(entry.attachments);
  const author = entry.actor_id;
  const authorName = author
    ? author === user.id
      ? t("me")
      : (names.person(author) ?? t("someone"))
    : t("someone");
  const moment = dayMoment(new Date(entry.occurred_at), now, settings);
  const when = moment.day ? t(`when.${moment.day}`, { time: moment.time }) : moment.exact;
  const edited = entry.edited_at ? dayMoment(new Date(entry.edited_at), now, settings) : null;
  const manage = canManageEntry(entry, {
    userId: user.id,
    // The owner of the company (its own or one the account added, 38.1); not while looking "as" a worker.
    isOwner: workspace.role === "owner" && !workspace.preview,
    canWrite,
  });
  const long = useMemo(
    () =>
      visualLines(
        plainEntry(
          text,
          (id) => names.person(id) ?? "",
          (id) => names.contact(id) ?? "",
        ),
      ) > ENTRY_COLLAPSE_LINES,
    [text, names],
  );
  const Icon = ACTIVITY_ICONS[entry.type];

  async function save(payload: ComposerPayload) {
    setFailed(null);
    try {
      await edit.mutateAsync({
        id: entry.id,
        content: payload.content,
        type: payload.type,
        ...(payload.occurredAt ? { occurredAt: payload.occurredAt } : {}),
        files: payload.files,
      });
      setEditing(false);
      return true;
    } catch (error) {
      setFailed(
        error instanceof DealEntryFailure
          ? t(`errors.${errorKey(error.code)}`)
          : t("errors.failed"),
      );
      return false;
    }
  }

  return (
    <li
      className="relative flex gap-3 pb-4 last:pb-0"
      data-testid="deal-entry"
      data-entry-id={entry.id}
    >
      {!last && <span aria-hidden className="absolute top-8 bottom-0 left-3.5 w-px bg-line/70" />}
      <span className="relative shrink-0">
        <Avatar
          src={author ? names.avatar(author) : null}
          name={authorName}
          className="size-7 text-[10px] ring-2 ring-surface"
        />
      </span>
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-violet/20 bg-violet/[0.06] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
          <span className="font-medium text-ink-soft">{authorName}</span>
          {entry.type !== "note" && isEntryType(entry.type) && (
            <span className="inline-flex items-center gap-1">
              <Icon aria-hidden className="size-3.5" />
              {tTypes(entry.type)}
            </span>
          )}
          <time dateTime={entry.occurred_at} title={moment.exact} data-testid="deal-entry-time">
            {when}
          </time>
          {edited && <span title={t("editedAt", { when: edited.exact })}>· {t("edited")}</span>}
          <ViaBadge via={entry.created_via} client={entry.created_via_client} compact />
          {manage && !editing && (
            <Menu.Root>
              <Menu.Trigger
                aria-label={t("entryActions")}
                title={t("entryActions")}
                data-testid="deal-entry-menu"
                className="-my-2 ml-auto grid size-11 cursor-pointer place-items-center rounded-full text-ink-muted outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:size-7"
              >
                <EllipsisIcon aria-hidden className="size-4" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner sideOffset={4} align="end" className="z-popover">
                  <Menu.Popup className="min-w-44 rounded-xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none">
                    <Menu.Item
                      onClick={() => setEditing(true)}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm text-ink-soft outline-none data-highlighted:bg-surface-hover data-highlighted:text-ink mouse:min-h-9"
                    >
                      <PencilIcon aria-hidden className="size-4" />
                      {t("edit")}
                    </Menu.Item>
                    <Menu.Item
                      onClick={() => setConfirming(true)}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm text-destructive outline-none data-highlighted:bg-surface-hover mouse:min-h-9"
                    >
                      <Trash2Icon aria-hidden className="size-4" />
                      {t("delete")}
                    </Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          )}
        </div>

        {editing ? (
          <div className="mt-2">
            <DealEntryComposer
              mode="edit"
              dealId={dealId}
              spaceId={spaceId}
              autoFocus
              initial={{
                ...decodeEntry(
                  text,
                  (id) => names.person(id) ?? t("someone"),
                  (id) => names.contact(id) ?? t("someContact"),
                ),
                type: isEntryType(entry.type) ? entry.type : "note",
                occurredAt: entry.occurred_at,
                files: files.map((file) => ({
                  key: file.path,
                  name: file.name,
                  type: file.type,
                  path: file.path,
                  failed: false,
                })),
              }}
              onSubmit={save}
              onCancel={() => {
                setEditing(false);
                setFailed(null);
              }}
            />
          </div>
        ) : (
          <>
            {text && (
              <div className="relative mt-1">
                <div
                  className={cn(long && !expanded && "line-clamp-6 overflow-hidden")}
                  data-testid="deal-entry-text"
                >
                  <EntryTextView
                    text={text}
                    personName={names.person}
                    contactName={names.contact}
                  />
                </div>
                {long && (
                  <button
                    type="button"
                    onClick={() => setExpanded((value) => !value)}
                    aria-expanded={expanded}
                    className="mt-1 min-h-11 cursor-pointer text-xs font-medium text-violet outline-none hover:underline focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-0"
                  >
                    {expanded ? t("showLess") : t("showAll")}
                  </button>
                )}
              </div>
            )}
            {files.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t("files")}>
                {files.map((file) => {
                  const FileKind = file.type.startsWith("image/") ? ImageIcon : FileIcon;
                  return (
                    <li key={file.path}>
                      <button
                        type="button"
                        onClick={async () => {
                          // A blank window first, so the browser does not block it after the wait.
                          const tab = window.open("", "_blank");
                          try {
                            const url = await openFile(file.path);
                            if (tab) {
                              tab.opener = null;
                              tab.location.href = url;
                            } else window.location.href = url;
                          } catch {
                            tab?.close();
                            setFailed(t("errors.fileOpen"));
                          }
                        }}
                        className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface/70 px-2.5 text-xs text-ink-soft outline-none hover:border-line-strong hover:text-ink focus-visible:ring-3 focus-visible:ring-violet/40 mouse:min-h-7"
                      >
                        <FileKind aria-hidden className="size-3.5 shrink-0" />
                        <span className="max-w-56 truncate">{file.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
        {failed && (
          <p role="alert" className="mt-1 text-xs text-pink">
            {failed}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmLabel={t("deleteConfirm")}
        cancelLabel={t("cancel")}
        closeLabel={t("close")}
        pending={remove.isPending}
        error={remove.isError ? t("errors.deleteFailed") : null}
        onConfirm={() =>
          remove.mutate(entry.id, {
            onSuccess: () => setConfirming(false),
          })
        }
      />
    </li>
  );
}

/** The translation of a refusal; unknown ones are a plain failure. */
export function errorKey(code: string): string {
  return [
    "notFound",
    "forbidden",
    "readOnly",
    "future",
    "empty",
    "contactNotOnDeal",
    "fileMissing",
    "fileType",
    "fileTooLarge",
  ].includes(code)
    ? code
    : "failed";
}

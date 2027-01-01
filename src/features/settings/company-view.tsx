"use client";

import { useEffect, useState } from "react";
import { ArchiveIcon, ArchiveRestoreIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useProfile, useSession } from "@/features/account/queries";
import { SPACE_RESTORE_DAYS } from "@/features/account/create-space";
import {
  archiveSpaceAction,
  loadArchivedSpaces,
  renameSpaceAction,
  restoreSpaceAction,
} from "@/features/account/space-actions";
import { requestSpaceCreate } from "@/features/account/space-create-dialog";
import { COMPANY_NAME_MAX, type SpaceMembership } from "@/features/account/spaces";
import { formatDate } from "@/lib/format";
import { useFormatSettings } from "@/lib/use-format-settings";
import { ActionRow, SettingsPage, SettingsSection } from "./ui";

type Archived = Awaited<ReturnType<typeof loadArchivedSpaces>>[number];

/**
 * Settings → Company (38.1): the account's own companies, each to rename, the
 * added ones to archive (with a confirmation; nothing is deleted, they come
 * back within 30 days), and the archived ones to bring back. The account's
 * original company is never archived: it carries the plan, the notes and
 * Grady, so the last own company always stays.
 */
export function CompanyView() {
  const t = useTranslations("settings.company");
  const { spaces, spaceId, user } = useSession();
  const profile = useProfile();
  const own = spaces.filter((space) => space.role === "owner");
  const [renaming, setRenaming] = useState<SpaceMembership | null>(null);
  const [archiving, setArchiving] = useState<SpaceMembership | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [archived, setArchived] = useState<Archived[] | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const settings = useFormatSettings();

  useEffect(() => {
    let live = true;
    loadArchivedSpaces()
      .then((list) => live && setArchived(list))
      .catch(() => live && setArchived([]));
    return () => {
      live = false;
    };
  }, []);

  const nameOf = (space: SpaceMembership) =>
    (space.spaceId === user.id ? profile.company_name?.trim() : null) || space.companyName || t("unnamed");

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection id="settings-companies" title={t("own.title")} description={t("own.description")}>
        {own.map((space) => (
          <ActionRow
            key={space.spaceId}
            id={`settings-own-company-${space.spaceId}`}
            label={nameOf(space)}
            hint={
              space.spaceId === user.id
                ? t("own.original")
                : space.spaceId === spaceId
                  ? t("own.here")
                  : t("own.added")
            }
            action={
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setRenaming(space)} data-testid="company-rename">
                  <PencilIcon aria-hidden data-icon="inline-start" />
                  {t("rename")}
                </Button>
                {space.spaceId !== user.id && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setArchiveError(null);
                      setArchiving(space);
                    }}
                    data-testid="company-archive"
                  >
                    <ArchiveIcon aria-hidden data-icon="inline-start" />
                    {t("archive")}
                  </Button>
                )}
              </div>
            }
          />
        ))}
        <div className="pt-3">
          <Button variant="outline" onClick={requestSpaceCreate} data-testid="company-add">
            <PlusIcon aria-hidden data-icon="inline-start" />
            {t("add")}
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection
        id="settings-archived-companies"
        title={t("archived.title")}
        description={t("archived.description", { days: SPACE_RESTORE_DAYS })}
      >
        {archived === null ? null : archived.length === 0 ? (
          <p className="py-3 text-sm text-ink-muted">{t("archived.empty")}</p>
        ) : (
          archived.map((item) => (
            <ActionRow
              key={item.spaceId}
              id={`settings-archived-company-${item.spaceId}`}
              label={item.name ?? t("unnamed")}
              hint={t("archived.since", { date: formatDate(new Date(item.archivedAt), settings) })}
              action={
                item.restorable ? (
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={async () => {
                      setPending(true);
                      setRestoreError(null);
                      const result = await restoreSpaceAction(item.spaceId).catch(() => null);
                      if (result?.ok) {
                        window.location.reload();
                        return;
                      }
                      setPending(false);
                      setRestoreError(
                        result && !result.ok && result.error === "expired" ? t("archived.expired") : t("failed"),
                      );
                    }}
                  >
                    <ArchiveRestoreIcon aria-hidden data-icon="inline-start" />
                    {t("restore")}
                  </Button>
                ) : (
                  <span className="text-xs text-ink-muted">{t("archived.expired")}</span>
                )
              }
            />
          ))
        )}
        {restoreError && <FormAlert>{restoreError}</FormAlert>}
      </SettingsSection>

      {renaming && (
        <RenameDialog
          space={renaming}
          current={nameOf(renaming)}
          onClose={() => setRenaming(null)}
        />
      )}
      <ConfirmDialog
        open={archiving !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setArchiving(null);
        }}
        title={t("archiveTitle", { name: archiving ? nameOf(archiving) : "" })}
        description={t("archiveText", { days: SPACE_RESTORE_DAYS })}
        confirmLabel={t("archive")}
        cancelLabel={t("cancel")}
        closeLabel={t("cancel")}
        pending={pending}
        error={archiveError}
        onConfirm={async () => {
          if (!archiving) return;
          setPending(true);
          const result = await archiveSpaceAction(archiving.spaceId).catch(() => null);
          if (result?.ok) {
            // A full load: the switcher and, when it was open, the active company start over.
            window.location.reload();
            return;
          }
          setPending(false);
          setArchiveError(t("failed"));
        }}
      />
    </SettingsPage>
  );
}

function RenameDialog({
  space,
  current,
  onClose,
}: {
  space: SpaceMembership;
  current: string;
  onClose: () => void;
}) {
  const t = useTranslations("settings.company");
  const [name, setName] = useState(space.companyName ? current : "");
  const [error, setError] = useState<"required" | "failed" | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t("renameTitle")}
      closeLabel={t("cancel")}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const next = name.trim().slice(0, COMPANY_NAME_MAX);
          if (!next) {
            setError("required");
            return;
          }
          setPending(true);
          const result = await renameSpaceAction(space.spaceId, next, "settings").catch(() => null);
          if (result?.ok) {
            window.location.reload();
            return;
          }
          setPending(false);
          setError("failed");
        }}
      >
        <FormField id="company-rename" label={t("name")} error={error === "required" ? t("required") : undefined}>
          <Input
            {...fieldA11y("company-rename", error === "required" ? true : undefined)}
            value={name}
            maxLength={COMPANY_NAME_MAX}
            autoComplete="organization"
            autoFocus
            onChange={(event) => {
              setName(event.target.value);
              if (error === "required") setError(null);
            }}
          />
        </FormField>
        {error === "failed" && <FormAlert>{t("failed")}</FormAlert>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {t("save")}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

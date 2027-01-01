"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { track } from "@/lib/analytics/client";
import { useAfterContent } from "@/lib/after-content";
import { useProfile, useSession, useUpdateProfile } from "./queries";
import { renameSpaceAction } from "./space-actions";
import { COMPANY_NAME_MAX, isAddedCompany, needsName, takeNameOffer } from "./spaces";

/** Asks the switcher's naming dialog to open (the "Name the company" item of the menu). */
const NAME_EVENT = "gradus:space-name";

export function requestSpaceName() {
  window.dispatchEvent(new Event(NAME_EVENT));
}

/**
 * Companies without a name stop existing (36.5): after switching into the
 * own company that has none, and from the switcher's "Name the company", the
 * app asks for one. The name is the profile's company name, the same field as
 * Settings → Account, so the switcher and the people invited see it at once.
 * Only in the own space and after the onboarding (which has its own steps).
 */
export function SpaceNameHost() {
  const { spaces, spaceId, user } = useSession();
  const profile = useProfile();
  const active = spaces.find((space) => space.spaceId === spaceId) ?? null;
  const unnamed =
    needsName(active, profile.company_name, user.id) && Boolean(profile.onboarding_completed_at);
  const [open, setOpen] = useState<"offer" | "menu" | null>(null);
  // A modal dialog hides the rest of the page from assistive tech; opened
  // before the page under the skeleton hydrates, React would find those marks
  // in the server's HTML. So the offer waits for the content (after-content.ts).
  const contentReady = useAfterContent();
  const offer = useRef<boolean | null>(null);

  // A switch into this company asked for the offer; taken once per page load
  // (the switch reloads the app), whatever happens.
  useEffect(() => {
    if (offer.current !== null) return;
    const storage = typeof window === "undefined" ? null : window.sessionStorage;
    offer.current = takeNameOffer(storage, spaceId) && unnamed;
  }, [spaceId, unnamed]);

  useEffect(() => {
    if (!contentReady || !offer.current) return;
    offer.current = false;
    setOpen("offer");
  }, [contentReady]);

  useEffect(() => {
    const onRequest = () => setOpen("menu");
    window.addEventListener(NAME_EVENT, onRequest);
    return () => window.removeEventListener(NAME_EVENT, onRequest);
  }, []);

  if (!open) return null;
  // An added company (38.1) is named through space_rename(); the own one in the profile.
  const added = isAddedCompany(active, user.id) ? active!.spaceId : null;
  return <SpaceNameDialog via={open} addedSpace={added} onClose={() => setOpen(null)} />;
}

function SpaceNameDialog({
  via,
  addedSpace,
  onClose,
}: {
  via: "offer" | "menu";
  addedSpace: string | null;
  onClose: () => void;
}) {
  const t = useTranslations("spaces.name");
  const profile = useProfile();
  const update = useUpdateProfile();
  const [name, setName] = useState(addedSpace ? "" : (profile.company_name ?? ""));
  const [error, setError] = useState<"required" | "failed" | null>(null);
  const [renaming, setRenaming] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = name.trim().slice(0, COMPANY_NAME_MAX);
    if (!next) {
      setError("required");
      return;
    }
    setError(null);
    try {
      if (addedSpace) {
        setRenaming(true);
        const result = await renameSpaceAction(addedSpace, next, via);
        if (!result.ok) throw new Error(result.error);
        // The switcher's list comes with the app's start: load it again with the name.
        window.location.reload();
        return;
      }
      await update.mutateAsync({ company_name: next });
      track("settings_changed", { setting: "company_name", value: via });
      onClose();
    } catch {
      setRenaming(false);
      setError("failed");
    }
  }
  const pending = update.isPending || renaming;

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t("title")}
      closeLabel={t("close")}
    >
      <form onSubmit={submit} className="flex flex-col gap-5" data-testid="space-name-dialog">
        <p className="text-sm text-ink-soft">{t("text")}</p>
        <FormField id="space-name" label={t("label")} error={error === "required" ? t("required") : undefined}>
          <Input
            {...fieldA11y("space-name", error === "required" ? true : undefined)}
            value={name}
            maxLength={COMPANY_NAME_MAX}
            autoComplete="organization"
            placeholder={t("placeholder")}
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
            {t("later")}
          </Button>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending && (
              <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
            )}
            {t("save")}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

"use client";

import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { AvatarGroup } from "@/components/ui/avatar-group";
import { cn } from "@/lib/utils";
import { typingLabel } from "./people";
import type { CollabColor } from "./provider";
import type { SessionSnapshot } from "./session";

const RING: Record<CollabColor, string> = {
  violet: "ring-violet",
  teal: "ring-teal",
  gold: "ring-gold",
  green: "ring-green",
  orange: "ring-orange",
  pink: "ring-pink",
};

/** The faces of the people who have the note open right now, each ringed in their cursor colour; the list says who writes and who reads. */
export function LivePeople({ snapshot, className }: { snapshot: SessionSnapshot; className?: string }) {
  const t = useTranslations("notes.live");
  const people = snapshot.people;
  if (people.length === 0) return null;
  return (
    <AvatarGroup
      people={people.map((person) => ({
        id: person.userId,
        name: person.name,
        src: person.avatarUrl,
        presenceOf: person.userId,
        hint: person.writer ? t("writing") : t("reading"),
        ring: RING[person.color],
      }))}
      size="sm"
      max={5}
      surface="canvas"
      label={t("here", { names: people.map((person) => person.name).join(", ") })}
      title={t("listTitle")}
      testId="note-live-people"
      className={cn("mx-1", className)}
    />
  );
}

/** Saving and the connection, quietly next to the date; "Píše Váša…" while someone types. */
export function LiveStatus({ snapshot }: { snapshot: SessionSnapshot }) {
  const t = useTranslations("notes.live");
  const status = snapshot.save;
  const offline = status === "offline";
  const warn = status === "error" || offline || status === "tooLarge" || status === "denied";
  const typing = typingLabel(snapshot.typing, (key, values) => t(`typing.${key}`, values));
  return (
    <>
      <span
        role="status"
        aria-live="polite"
        data-testid="note-save-status"
        data-status={status}
        data-connection={snapshot.connection}
        className={cn(
          "inline-flex items-center gap-1.5 text-xs transition-colors",
          warn ? "text-orange" : "text-ink-muted",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "size-1.5 rounded-full",
            status === "saved"
              ? "bg-green/70"
              : warn
                ? "bg-orange"
                : "animate-pulse bg-ink-muted motion-reduce:animate-none",
          )}
        />
        {t(`status.${status}`)}
      </span>
      {typing && (
        <>
          <span className="mx-2">·</span>
          <span className="text-xs text-teal" data-testid="note-live-typing" aria-live="polite">
            {typing}
          </span>
        </>
      )}
    </>
  );
}

/** Why the note can not be written now, when it is a limit or the access ended. */
export function LiveNotice({ snapshot }: { snapshot: SessionSnapshot }) {
  const t = useTranslations("notes.live");
  const message =
    snapshot.phase === "gone"
      ? t("gone")
      : snapshot.limit === "people"
        ? t("limitPeople", { max: 10 })
        : snapshot.limit === "size"
          ? t("limitSize")
          : null;
  if (!message) return null;
  return (
    <p
      role="status"
      data-testid="note-live-limit"
      data-reason={snapshot.phase === "gone" ? "gone" : (snapshot.limit ?? undefined)}
      className="mb-3 flex items-center gap-2 rounded-xl bg-orange/10 px-3 py-2 text-xs text-orange"
    >
      <InfoIcon aria-hidden className="size-3.5 shrink-0" />
      {message}
    </p>
  );
}

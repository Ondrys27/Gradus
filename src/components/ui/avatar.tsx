"use client";

import { useState, type CSSProperties } from "react";
import Image from "next/image";
import { UserRoundIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PresenceDot, usePresenceOf } from "./presence";

/** Up to two initials from a name or e-mail, e.g. "Ondřej Otava" → "OO". */
export function initialsOf(name: string | null | undefined): string {
  const clean = (name ?? "").split("@")[0].trim();
  if (!clean) return "";
  const words = clean.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]];
  return letters
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

/** The largest avatar (size-24), the intrinsic size of the <img>. */
const AVATAR_SOURCE_PX = 96;

/**
 * The colour of the initials. A person keeps one everywhere (33.2): it comes
 * from their id through avatarToneFor(); a thing without an id is violet.
 */
export const AVATAR_TONES = ["violet", "teal", "gold", "green", "orange", "pink"] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number];

/** Static class maps so Tailwind can see every class name. */
const TONE_CLASSES: Record<AvatarTone, string> = {
  violet: "border-violet/50 bg-violet/15 text-violet",
  teal: "border-teal/50 bg-teal/15 text-teal",
  gold: "border-gold/50 bg-gold/15 text-gold",
  green: "border-green/50 bg-green/15 text-green",
  orange: "border-orange/50 bg-orange/15 text-orange",
  pink: "border-pink/50 bg-pink/15 text-pink",
};

/** The same tone for the same key (an account id), spread evenly over the palette. */
export function avatarToneFor(key: string | null | undefined): AvatarTone {
  if (!key) return "violet";
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

/** A person is a circle; a client's contact (a company) a rounded square, so the two never pass for each other. */
export type AvatarShape = "circle" | "square";

const SHAPE_CLASSES: Record<AvatarShape, string> = {
  circle: "rounded-full",
  square: "rounded-[28%]",
};

export function Avatar({
  src,
  name,
  presenceOf,
  presenceClassName,
  tone,
  shape = "circle",
  className,
  style,
}: {
  src?: string | null;
  /** Used for initials when there is no picture. */
  name?: string | null;
  /** The colour of the initials; without it, the account of `presenceOf` keeps one colour everywhere, anything else is violet. */
  tone?: AvatarTone;
  shape?: AvatarShape;
  /**
   * The account of a person of the company: a green (online) or yellow
   * (away) dot at the photo, as far as both show their status (30.5).
   */
  presenceOf?: string | null;
  /** Where the dot sits, when something else takes the bottom right (a camera button). */
  presenceClassName?: string;
  className?: string;
  /** The layer in a stack (AvatarGroup). */
  style?: CSSProperties;
}) {
  const initials = initialsOf(name);
  const presence = usePresenceOf(presenceOf);
  // A picture that does not load (deleted, offline, a refused request) falls
  // back to the initials, never to the browser's broken image; a new address
  // gets its own try.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = src && failed !== src ? src : null;
  return (
    <span
      className={cn(
        // No overflow-hidden: the presence dot sits over the edge; the picture rounds itself.
        "relative grid size-9 shrink-0 place-items-center border text-sm font-semibold select-none",
        SHAPE_CLASSES[shape],
        TONE_CLASSES[tone ?? avatarToneFor(presenceOf)],
        className,
      )}
      style={style}
    >
      {picture ? (
        // The stored file itself (images are not optimised, next.config.ts): 512 px, cropped on upload.
        <Image
          src={picture}
          alt=""
          width={AVATAR_SOURCE_PX}
          height={AVATAR_SOURCE_PX}
          className="size-full rounded-[inherit] object-cover"
          draggable={false}
          data-avatar-image=""
          onError={() => setFailed(picture)}
        />
      ) : initials ? (
        <span aria-hidden>{initials}</span>
      ) : (
        <UserRoundIcon aria-hidden className="size-[45%]" />
      )}
      {presence && (
        <PresenceDot
          status={presence.status}
          className={cn("absolute -right-px -bottom-px", presenceClassName)}
        />
      )}
    </span>
  );
}

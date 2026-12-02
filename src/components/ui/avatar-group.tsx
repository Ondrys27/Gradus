"use client";

import { useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { Popover } from "@base-ui/react/popover";
import { cn } from "@/lib/utils";
import { Avatar, avatarToneFor, type AvatarShape } from "./avatar";

/**
 * Several people next to each other (33.2): the people on a deal, who has a
 * note open, who a note is shared with, the members of a group. One shared
 * way to draw them, so the overlap is on purpose everywhere: a quarter of
 * the face, a thin edge in the colour of the background the faces stand on
 * (never transparent), the first person on top, at most 3–4 faces and the
 * rest as "+N" in the same shape. A hover or a tap opens the whole list
 * with names and roles. The online dot would hide under a neighbour, so
 * a stack shows it only in the list; a row (no overlap) shows it on the face.
 */
export type AvatarGroupPerson = {
  id: string;
  name: string;
  src?: string | null;
  /** The account, for the online dot (30.5) in the list and on the faces of a row. */
  presenceOf?: string | null;
  /** The second line in the list: the role on the deal, the job, "owner". */
  hint?: string | null;
  /** A ring in the person's own colour (the cursor colour of a live note) instead of the background's. */
  ring?: string;
};

export type AvatarGroupSize = "xs" | "sm" | "md";

/**
 * The face, how much the next one moves over it and how many slots fit. The
 * 2 px edge counts into the hidden quarter (5 of 20, 6 of 24, 8 of 32 px),
 * so two-letter initials stay whole.
 */
const SIZES: Record<AvatarGroupSize, { face: string; overlap: string; slots: number }> = {
  xs: { face: "size-5 text-[9px]", overlap: "-ml-[3px]", slots: 3 },
  sm: { face: "size-6 text-[10px]", overlap: "-ml-1", slots: 4 },
  md: { face: "size-8 text-xs", overlap: "-ml-1.5", slots: 4 },
};

/** What the faces stand on: the edge between them is drawn in that colour. */
export type AvatarGroupSurface = "surface" | "surface-hover" | "canvas";

const RINGS: Record<AvatarGroupSurface, string> = {
  surface: "ring-surface",
  "surface-hover": "ring-surface-hover",
  canvas: "ring-canvas",
};

/**
 * Which people get a face and how many hide behind "+N": everyone when they
 * fit, otherwise one slot fewer than fit, the last slot being the count.
 */
export function splitFaces<T>(people: readonly T[], slots: number): { faces: T[]; more: number } {
  if (people.length <= slots) return { faces: [...people], more: 0 };
  const shown = Math.max(1, slots - 1);
  return { faces: people.slice(0, shown), more: people.length - shown };
}

/** Stops a click, a pointer or Enter inside a card from opening or dragging the card. */
function keepToSelf(event: MouseEvent | PointerEvent | KeyboardEvent) {
  event.stopPropagation();
}

export function AvatarGroup({
  people,
  size = "sm",
  max,
  layout = "stack",
  shape = "circle",
  surface = "surface",
  label,
  title,
  interactive = true,
  className,
  testId,
}: {
  people: readonly AvatarGroupPerson[];
  size?: AvatarGroupSize;
  /** Slots (faces plus "+N") when the place has room for more or less than the size says. */
  max?: number;
  /** A stack overlaps by a quarter; a row stands side by side where there is room. */
  layout?: "stack" | "row";
  shape?: AvatarShape;
  surface?: AvatarGroupSurface;
  /** The accessible name of the group: "People on the deal: Jana, Petr and 2 more". */
  label: string;
  /** The heading of the list. */
  title?: string;
  /** Off where the group sits inside another control (a select's trigger) that opens its own list. */
  interactive?: boolean;
  className?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const spec = SIZES[size];
  const stacked = layout === "stack";
  const { faces, more } = splitFaces(people, max ?? spec.slots);
  const ring = RINGS[surface];

  if (people.length === 0) return null;

  const faceClass = (index: number) =>
    cn(spec.face, stacked && "relative ring-2", stacked && ring, stacked && index > 0 && spec.overlap);
  // The first person on top; the count is a label, not a face, so it stands whole above the last one.
  const layer = (index: number): CSSProperties | undefined =>
    stacked ? { zIndex: index === faces.length ? faces.length + 2 : faces.length + 1 - index } : undefined;

  const group = (
    <>
      {faces.map((person, index) => (
        <Avatar
          key={person.id}
          src={person.src}
          name={person.name}
          tone={avatarToneFor(person.id)}
          shape={shape}
          // In a stack the dot would hide under the neighbour: the list has it.
          presenceOf={stacked ? null : person.presenceOf}
          className={cn(faceClass(index), stacked && person.ring)}
          style={layer(index)}
        />
      ))}
      {more > 0 && (
        <span
          aria-hidden
          data-more={more}
          style={layer(faces.length)}
          className={cn(
            "grid shrink-0 place-items-center border border-line-strong bg-surface-hover font-semibold text-ink-soft tabular-nums select-none",
            shape === "circle" ? "rounded-full" : "rounded-[28%]",
            faceClass(faces.length),
          )}
        >
          +{more}
        </span>
      )}
    </>
  );

  const frame = cn("isolate inline-flex shrink-0 items-center", !stacked && "gap-1.5", className);

  if (!interactive) {
    return (
      <span role="img" aria-label={label} title={label} data-testid={testId} data-count={people.length} className={frame}>
        {group}
      </span>
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        openOnHover
        delay={150}
        aria-label={label}
        data-testid={testId}
        data-count={people.length}
        onClick={keepToSelf}
        onPointerDown={keepToSelf}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") keepToSelf(event);
        }}
        // The faces are small; the finger gets a 44 px area around them.
        className={cn(
          frame,
          "relative cursor-pointer rounded-full outline-none after:absolute after:-inset-3 after:content-[''] focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:opacity-90",
        )}
      >
        {group}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={12} className="z-popover">
          <Popover.Popup
            onClick={keepToSelf}
            onPointerDown={keepToSelf}
            className="w-64 max-w-[calc(100vw-24px)] rounded-2xl border border-line-strong bg-surface p-1.5 shadow-popover outline-none"
          >
            {title && (
              <Popover.Title className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">
                {title}
              </Popover.Title>
            )}
            <ul className="flex max-h-72 flex-col overflow-y-auto overscroll-contain" data-testid={testId ? `${testId}-list` : undefined}>
              {people.map((person) => (
                <li key={person.id} className="flex min-h-10 items-center gap-2.5 rounded-xl px-2 py-1">
                  <Avatar
                    src={person.src}
                    name={person.name}
                    tone={avatarToneFor(person.id)}
                    shape={shape}
                    presenceOf={person.presenceOf}
                    className="size-7 text-[11px]"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-ink">{person.name}</span>
                    {person.hint && <span className="truncate text-xs text-ink-muted">{person.hint}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

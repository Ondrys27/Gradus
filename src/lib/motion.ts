/**
 * The language of motion (35.2): every length, curve and spacing the app
 * animates with, in one place. CSS reads the same values from globals.css
 * (`--motion-*`, `--ease-*`; `motion.test.ts` keeps the two in step),
 * Framer Motion and `animate()` read them from here.
 *
 * Rules (CLAUDE.md → Rozhraní → Pohyb):
 *  - only `opacity` and `transform` move (the compositor does them without
 *    the main thread); the one named exception is the fill of a ring
 *    (`stroke-dashoffset`),
 *  - motion never blocks a click: a navigation under way cuts the running
 *    animation short, overlays let pointer events through,
 *  - nothing takes longer than `max` (600 ms) except the start of the app,
 *  - a repeated motion is shorter than the first (a value that changes counts
 *    from where it was, a page seen before fades faster),
 *  - `prefers-reduced-motion` and the person's own choice (motion-preference.ts)
 *    turn the start, the assembly and the counting off; only a fade remains.
 */

/** Durations in milliseconds. */
export const MOTION_MS = {
  /** A press, a hover, the old page fading out. */
  fast: 120,
  /** The ordinary entrance or exit of one element. */
  base: 220,
  /** A larger surface arriving (a dialog, a panel). */
  slow: 320,
  /** Everything of one page is in place within this, staggers included. */
  pageEnter: 500,
  /** A number counting up, a bar filling, a ring closing. */
  count: 600,
  /** The longest any single motion may take, the start of the app aside. */
  max: 600,
  /** The start of the app, from the mark to the revealed page, at most. */
  appStart: 1100,
} as const;

/** The same, in seconds, for Framer Motion. */
export const MOTION_S = {
  fast: MOTION_MS.fast / 1000,
  base: MOTION_MS.base / 1000,
  slow: MOTION_MS.slow / 1000,
  pageEnter: MOTION_MS.pageEnter / 1000,
  count: MOTION_MS.count / 1000,
  max: MOTION_MS.max / 1000,
  appStart: MOTION_MS.appStart / 1000,
} as const;

/** Cubic béziers as Framer Motion takes them. */
export const EASE = {
  /** An entrance: quick off the mark, a soft landing. */
  enter: [0.16, 1, 0.3, 1],
  /** An exit: eases in, leaves fast; nothing lingers. */
  exit: [0.4, 0, 1, 1],
  /** A change in place (a size, a colour): symmetric. */
  standard: [0.2, 0, 0, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** The same curves as CSS. */
export const EASE_CSS = {
  enter: "cubic-bezier(0.16, 1, 0.3, 1)",
  exit: "cubic-bezier(0.4, 0, 1, 1)",
  standard: "cubic-bezier(0.2, 0, 0, 1)",
} as const;

/** Springs for things the hand moves or drops. */
export const SPRING = {
  /** Something that follows a drag or lands after it. */
  drag: { type: "spring", stiffness: 420, damping: 34 },
  /** A snap into place with a little overshoot (an unlock, a tick). */
  snap: { type: "spring", stiffness: 420, damping: 16 },
  /** A surface gliding to its new place (the widget board). */
  layout: { type: "spring", stiffness: 420, damping: 38, mass: 0.9 },
} as const;

/** The assembly of a page: how far apart the elements enter. */
export const STAGGER = {
  /** Milliseconds between one element and the next. */
  stepMs: 30,
  /** How many elements wait their turn; everything after them arrives with the last. */
  max: 8,
  /** A row of a list rises this many pixels while it fades in. */
  risePx: 6,
} as const;

/** The delay (ms) of the `index`-th element of a staggered group. */
export function staggerDelayMs(index: number, stepMs: number = STAGGER.stepMs): number {
  return Math.min(Math.max(index, 0), STAGGER.max - 1) * stepMs;
}

/** Framer Motion transitions built from the tokens. */
export const TRANSITION = {
  fast: { duration: MOTION_S.fast, ease: EASE.standard },
  enter: { duration: MOTION_S.base, ease: EASE.enter },
  exit: { duration: MOTION_S.fast, ease: EASE.exit },
  slow: { duration: MOTION_S.slow, ease: EASE.enter },
  count: { duration: MOTION_S.count, ease: EASE.enter },
  /** No motion at all (reduced motion, or a change that must be instant). */
  none: { duration: 0 },
} as const;

/**
 * A conversation with Grady (38.4): the "typing" dots pulse in a loop, one
 * dot a step after another, and the bubbles of one long answer arrive a gap
 * apart, like a person sending a few messages.
 */
export const CHAT_MS = {
  /** One pulse of the typing dots (a loop, not a one-off motion). */
  typingLoop: 900,
  /** Between one dot and the next. */
  typingStep: 150,
  /** Between the bubbles of one answer. */
  bubbleGap: 450,
} as const;

/** The start of the app (app-start.tsx): the beats, in ms, within `appStart`. */
export const APP_START_MS = {
  /** The three steps of the mark rise one after another. */
  stepDelay: 50,
  stepRise: 220,
  /** The mark flies to its place in the menu. */
  fly: 280,
  /** The plate fades away from the page, starting a quarter into the flight. */
  reveal: 320,
  /** After the mark has risen, the start waits for the page at most this long. */
  maxHold: MOTION_MS.appStart - (220 + 2 * 50) - 280 - 320,
  /** The start counts as played again only after this long away (ms). */
  replayAfter: 30 * 60_000,
} as const;

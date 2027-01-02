import { cn } from "@/lib/utils";

/**
 * The shared measures of the public website (38.5, docs/navrhy/uvodni-stranka-2027-01.png):
 * one column 72 px from the edges at 1440 px, headlines in the display face
 * set extra bold and tight, body text in Inter. Colours come from the `web`
 * and `web-dark` palettes in globals.css, never from here.
 */

/** The website's palette (globals.css): cream paper; dark bands carry `web-dark` themselves. */
export const WEB_THEME = "web";

/** The page column: 5 vw on wide screens = 72 px at 1440 px. */
export const WRAP = "mx-auto w-full max-w-[90rem] px-5 sm:px-8 lg:px-[5vw]";

export const DISPLAY = "font-display font-extrabold tracking-[-0.04em] text-ink";

/** A section headline ("Ráno otevřeš a vidíš, co hoří."). */
export const HEADLINE = cn(
  DISPLAY,
  "text-[2.75rem] leading-[0.96] text-balance sm:text-6xl lg:text-[clamp(4rem,6.9vw,6.25rem)]",
);

/** The two biggest lines of the page: the hero and the closing. */
export const HERO_HEADLINE = cn(
  DISPLAY,
  "text-[clamp(4.75rem,22vw,6.5rem)] leading-[0.9] sm:text-[clamp(6rem,13.5vw,12.5rem)]",
);

/** A paragraph under a headline. */
export const LEAD = "text-lg leading-[1.45] text-ink-soft sm:text-xl";

type WebButtonLook = "violet" | "ink";

/**
 * The website's button: a solid block with an ink frame and a hard shadow
 * that the press pushes in. `violet` on paper, `ink` on the violet band.
 */
export function webButtonClass(look: WebButtonLook = "violet"): string {
  return cn(
    "inline-flex h-14 items-center justify-center rounded-xl border-2 border-ink px-6 text-base font-bold whitespace-nowrap outline-none transition-[transform,box-shadow] duration-(--motion-fast) ease-(--ease-standard) select-none sm:h-16 sm:px-8 sm:text-lg",
    "shadow-[5px_5px_0_0_var(--color-ink)] hover:translate-x-px hover:translate-y-px hover:shadow-[4px_4px_0_0_var(--color-ink)] active:translate-x-[3px] active:translate-y-[3px] active:shadow-[2px_2px_0_0_var(--color-ink)]",
    "focus-visible:ring-4 focus-visible:ring-violet/40 motion-reduce:transition-none",
    look === "violet" ? "bg-violet text-on-violet" : "border-canvas bg-canvas text-ink",
  );
}

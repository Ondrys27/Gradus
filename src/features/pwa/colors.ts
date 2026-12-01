/**
 * Colours of the installed app outside CSS: the manifest (splash background,
 * the status bar on Android), the theme-color meta before the app loads and
 * the offline page, which has no stylesheet. They are the default theme's
 * values from globals.css; a test keeps them equal.
 */
export const PWA_COLORS = {
  canvas: "#070b1f",
  surface: "#0d1234",
  ink: "#ffffff",
  inkSoft: "#aeb8de",
  violet: "#7c5cff",
} as const;

/** The CSS variable each colour comes from. */
export const PWA_COLOR_SOURCES: Record<keyof typeof PWA_COLORS, string> = {
  canvas: "--color-canvas",
  surface: "--color-surface",
  ink: "--color-ink",
  inkSoft: "--color-ink-soft",
  violet: "--color-violet",
};

/**
 * The installed app's window (32.5): whether the page runs as the app on the
 * home screen or in the dock, and which links leave it for the browser.
 */

type StandaloneWindow = {
  matchMedia?: (query: string) => { matches: boolean };
  /** iOS adds `standalone` to the navigator of a page started from the home screen. */
  navigator?: object;
};

/** Display modes of an installed web app (the manifest asks for standalone). */
const APP_DISPLAY_MODES = ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"];

/** True in the installed app: a display mode of the manifest, or iOS's home-screen flag. */
export function isStandalone(win: StandaloneWindow | undefined = globalThis as StandaloneWindow): boolean {
  if (!win) return false;
  if ((win.navigator as { standalone?: unknown } | undefined)?.standalone === true) return true;
  const match = win.matchMedia;
  if (typeof match !== "function") return false;
  return APP_DISPLAY_MODES.some((mode) => {
    try {
      return match.call(win, `(display-mode: ${mode})`).matches;
    } catch {
      return false;
    }
  });
}

/**
 * The address a link should open in the browser instead of the app window:
 * a web page of another site. Links of Gradus itself, e-mail and phone links,
 * and downloads stay as they are.
 */
export function externalHref(
  link: { href: string; download?: boolean },
  origin: string,
): string | null {
  if (link.download) return null;
  let url: URL;
  try {
    url = new URL(link.href, origin);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.origin === origin) return null;
  return url.href;
}

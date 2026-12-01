import SCREENS from "./splash-screens.json";

/**
 * iOS start screens (32.5): Safari shows the picture whose media query
 * matches the screen exactly while the installed app opens; without one the
 * screen stays white. One picture per screen size in public/pwa/splash,
 * drawn by `bun run brand:assets` from the same list.
 */

export type SplashScreen = { device: string; width: number; height: number; ratio: number; landscape: boolean };

export const SPLASH_SCREENS: readonly SplashScreen[] = SCREENS;

export type StartupImage = { url: string; media: string };

export function splashFile(widthPx: number, heightPx: number): string {
  return `/pwa/splash/splash-${widthPx}x${heightPx}.png`;
}

export function startupImages(screens: readonly SplashScreen[] = SPLASH_SCREENS): StartupImage[] {
  return screens.flatMap((screen) => {
    const size = `(device-width: ${screen.width}px) and (device-height: ${screen.height}px) and (-webkit-device-pixel-ratio: ${screen.ratio})`;
    const w = screen.width * screen.ratio;
    const h = screen.height * screen.ratio;
    const portrait = { url: splashFile(w, h), media: `${size} and (orientation: portrait)` };
    if (!screen.landscape) return [portrait];
    return [portrait, { url: splashFile(h, w), media: `${size} and (orientation: landscape)` }];
  });
}

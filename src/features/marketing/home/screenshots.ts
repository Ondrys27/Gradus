/**
 * Screenshots of the app on the website. `bun run screenshots`
 * (scripts/screenshots.ts) writes them to /public/screenshots as WebP at 2×
 * of a 1440×900 viewport, the phone one at 2× of 390×844. They are in the
 * repository; screenshots.test.ts checks that each file is there.
 */
export const SCREENSHOT_NAMES = ["dashboard"] as const;
export type ScreenshotName = (typeof SCREENSHOT_NAMES)[number];

export const SCREENSHOT_WIDTH = 2880;
export const SCREENSHOT_HEIGHT = 1800;

export const MOBILE_SCREENSHOT_NAMES = ["dashboard-mobile"] as const;
export type MobileScreenshotName = (typeof MOBILE_SCREENSHOT_NAMES)[number];

export const MOBILE_SCREENSHOT_WIDTH = 780;
export const MOBILE_SCREENSHOT_HEIGHT = 1688;

/**
 * The public path of a screenshot. Never ask the disk whether the file is
 * there: the home page is made again once a day by a function on Vercel, where
 * /public is not on the disk, and the picture would drop out of the page.
 */
export function screenshotSrc(name: ScreenshotName | MobileScreenshotName): string {
  return `/screenshots/${name}.webp`;
}

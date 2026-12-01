/**
 * Which install guide fits the device and browser the page is open in
 * (32.5). Pure: the browser hands in its user agent and touch points, so the
 * same rules run in tests. iPadOS pretends to be a Mac; only its touch
 * points tell it apart.
 */

export const INSTALL_PLATFORMS = [
  "ios-safari",
  "ios-chrome",
  "android-chrome",
  "samsung",
  "mac-safari",
  "desktop-chromium",
] as const;

export type InstallPlatform = (typeof INSTALL_PLATFORMS)[number];

/** Every guide and "unsupported": a browser that cannot put a web app on the home screen or the dock (Firefox on a computer). */
export const DETECTED_PLATFORMS = [...INSTALL_PLATFORMS, "unsupported"] as const;
export type DetectedPlatform = (typeof DETECTED_PLATFORMS)[number];

export type DeviceInfo = {
  userAgent: string;
  /** navigator.maxTouchPoints; an iPad reports 5 with a Mac user agent. */
  maxTouchPoints?: number;
};

export function isIos({ userAgent, maxTouchPoints = 0 }: DeviceInfo): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/** A phone: iPhone or an Android phone (an Android tablet has no "Mobile" in its user agent). */
export function isPhoneDevice({ userAgent }: DeviceInfo): boolean {
  if (/iPhone|iPod/.test(userAgent)) return true;
  return /Android/.test(userAgent) && /Mobile/.test(userAgent);
}

export function detectInstallPlatform(device: DeviceInfo): DetectedPlatform {
  const ua = device.userAgent;
  if (isIos(device)) {
    // Chrome, Edge and Firefox on iOS add to the home screen from their own share button.
    return /CriOS|EdgiOS|FxiOS/.test(ua) ? "ios-chrome" : "ios-safari";
  }
  if (/SamsungBrowser/.test(ua)) return "samsung";
  if (/Android/.test(ua)) return "android-chrome";
  if (/Firefox\//.test(ua)) return "unsupported";
  if (/Edg\/|Chrome\/|Chromium\//.test(ua)) return "desktop-chromium";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua)) return "mac-safari";
  return "unsupported";
}

/** The device kind a guide is drawn on. */
export function platformDevice(platform: InstallPlatform): "phone" | "desktop" {
  return platform === "mac-safari" || platform === "desktop-chromium" ? "desktop" : "phone";
}

/** Browsers whose own install button the page can press (beforeinstallprompt). */
export function supportsInstallPrompt(platform: DetectedPlatform): boolean {
  return platform === "android-chrome" || platform === "samsung" || platform === "desktop-chromium";
}

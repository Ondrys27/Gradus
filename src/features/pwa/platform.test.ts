import { describe, expect, it } from "vitest";
import { detectInstallPlatform, isPhoneDevice, platformDevice, supportsInstallPrompt } from "./platform";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15",
  // iPadOS asks for the desktop site: a Mac user agent, told apart by touch.
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  windowsFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidTablet:
    "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  samsung:
    "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
};

describe("the install guide for a device", () => {
  it.each([
    ["iphoneSafari", 5, "ios-safari"],
    ["iphoneChrome", 5, "ios-chrome"],
    ["iphoneFirefox", 5, "ios-chrome"],
    ["ipad", 5, "ios-safari"],
    ["macSafari", 0, "mac-safari"],
    ["macChrome", 0, "desktop-chromium"],
    ["windowsEdge", 0, "desktop-chromium"],
    ["windowsFirefox", 0, "unsupported"],
    ["androidChrome", 5, "android-chrome"],
    ["samsung", 5, "samsung"],
  ] as const)("%s → %s", (key, touch, expected) => {
    expect(detectInstallPlatform({ userAgent: UA[key], maxTouchPoints: touch })).toBe(expected);
  });

  it("calls only phones phones: not an iPad, an Android tablet or a computer", () => {
    expect(isPhoneDevice({ userAgent: UA.iphoneSafari })).toBe(true);
    expect(isPhoneDevice({ userAgent: UA.androidChrome })).toBe(true);
    expect(isPhoneDevice({ userAgent: UA.samsung })).toBe(true);
    expect(isPhoneDevice({ userAgent: UA.ipad, maxTouchPoints: 5 })).toBe(false);
    expect(isPhoneDevice({ userAgent: UA.androidTablet })).toBe(false);
    expect(isPhoneDevice({ userAgent: UA.macChrome })).toBe(false);
  });

  it("draws the computers' guides on a window, the rest on a phone", () => {
    expect(platformDevice("mac-safari")).toBe("desktop");
    expect(platformDevice("desktop-chromium")).toBe("desktop");
    expect(platformDevice("ios-safari")).toBe("phone");
  });

  it("expects the browser's own install button only where browsers have one", () => {
    expect(supportsInstallPrompt("android-chrome")).toBe(true);
    expect(supportsInstallPrompt("desktop-chromium")).toBe(true);
    expect(supportsInstallPrompt("ios-safari")).toBe(false);
    expect(supportsInstallPrompt("mac-safari")).toBe(false);
  });
});

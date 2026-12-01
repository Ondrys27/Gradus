import { describe, expect, it } from "vitest";
import { externalHref, isStandalone } from "./display";

const ORIGIN = "https://gradus.example";

describe("links in the installed app", () => {
  it("sends pages of other sites to the browser", () => {
    expect(externalHref({ href: "https://stripe.com/checkout" }, ORIGIN)).toBe("https://stripe.com/checkout");
    expect(externalHref({ href: "http://example.com" }, ORIGIN)).toBe("http://example.com/");
  });

  it("keeps the app's own pages, e-mail and phone links and downloads in place", () => {
    expect(externalHref({ href: "/app/kalendar" }, ORIGIN)).toBeNull();
    expect(externalHref({ href: `${ORIGIN}/app` }, ORIGIN)).toBeNull();
    expect(externalHref({ href: "mailto:jan@example.com" }, ORIGIN)).toBeNull();
    expect(externalHref({ href: "tel:+420777000000" }, ORIGIN)).toBeNull();
    expect(externalHref({ href: "https://files.example/a.pdf", download: true }, ORIGIN)).toBeNull();
  });
});

describe("running as the installed app", () => {
  const media = (modes: string[]) => (query: string) => ({
    matches: modes.some((mode) => query === `(display-mode: ${mode})`),
  });

  it("knows the manifest's display modes and iOS's home-screen flag", () => {
    expect(isStandalone({ matchMedia: media(["standalone"]) })).toBe(true);
    expect(isStandalone({ matchMedia: media(["window-controls-overlay"]) })).toBe(true);
    expect(isStandalone({ matchMedia: media([]), navigator: { standalone: true } })).toBe(true);
    expect(isStandalone({ matchMedia: media(["browser"]), navigator: {} })).toBe(false);
    expect(isStandalone(undefined)).toBe(false);
  });
});

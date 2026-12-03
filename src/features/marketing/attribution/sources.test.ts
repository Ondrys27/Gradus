import { describe, expect, it } from "vitest";
import { channelOfHost, cleanHost, DIRECT_SOURCE, normalizeSource, sourceSlug } from "./sources";

describe("normalizeSource", () => {
  it("names every spelling of Instagram the same", () => {
    for (const source of ["instagram", "Instagram", "IG", "ig", " insta ", "l.instagram.com", "www.instagram.com"]) {
      expect(normalizeSource(source), source).toBe("instagram");
    }
    expect(normalizeSource(null, "l.instagram.com")).toBe("instagram");
    expect(normalizeSource(null, "https://l.instagram.com/?u=x")).toBe("instagram");
  });

  it("knows Facebook, TikTok, YouTube, LinkedIn and X by name and by domain", () => {
    expect(normalizeSource("fb")).toBe("facebook");
    expect(normalizeSource(null, "lm.facebook.com")).toBe("facebook");
    expect(normalizeSource(null, "m.facebook.com")).toBe("facebook");
    expect(normalizeSource("TikTok")).toBe("tiktok");
    expect(normalizeSource(null, "www.tiktok.com")).toBe("tiktok");
    expect(normalizeSource("yt")).toBe("youtube");
    expect(normalizeSource(null, "youtu.be")).toBe("youtube");
    expect(normalizeSource(null, "m.youtube.com")).toBe("youtube");
    expect(normalizeSource(null, "lnkd.in")).toBe("linkedin");
    expect(normalizeSource("twitter")).toBe("x");
    expect(normalizeSource(null, "t.co")).toBe("x");
  });

  it("puts Google of every country together, but webmail apart", () => {
    for (const host of ["google.com", "www.google.cz", "google.co.uk", "google.com.br", "news.google.de"]) {
      expect(normalizeSource(null, host), host).toBe("google");
    }
    expect(normalizeSource(null, "mail.google.com")).toBe("email");
    expect(normalizeSource(null, "email.seznam.cz")).toBe("email");
    expect(normalizeSource(null, "search.seznam.cz")).toBe("seznam");
    expect(normalizeSource("newsletter")).toBe("email");
    expect(normalizeSource("E-mail")).toBe("email");
  });

  it("knows the AI assistants that send people", () => {
    expect(normalizeSource(null, "chatgpt.com")).toBe("chatgpt");
    expect(normalizeSource("chatgpt.com")).toBe("chatgpt");
    expect(normalizeSource(null, "www.perplexity.ai")).toBe("perplexity");
    expect(normalizeSource(null, "claude.ai")).toBe("claude");
  });

  it("prefers the UTM source to the referrer", () => {
    expect(normalizeSource("partner", "l.instagram.com")).toBe("partner");
  });

  it("keeps an unknown source or site as a clean key", () => {
    expect(normalizeSource("Podnikatel Magazín")).toBe("podnikatel-magazin");
    expect(normalizeSource(null, "www.podnikatel.cz")).toBe("podnikatel.cz");
    expect(normalizeSource("<script>")).toBe("script");
  });

  it("never gives a channel the database would refuse", () => {
    expect(normalizeSource(null, "-weird.example.com")).toBe(DIRECT_SOURCE);
    expect(normalizeSource(null, ".dot.example.com")).toBe(DIRECT_SOURCE);
    expect(normalizeSource("x".repeat(200))).toHaveLength(60);
  });

  it("calls a visit with no source and no referrer direct", () => {
    expect(normalizeSource(null)).toBe(DIRECT_SOURCE);
    expect(normalizeSource("", "")).toBe(DIRECT_SOURCE);
    expect(normalizeSource("   ", "not a host")).toBe(DIRECT_SOURCE);
    expect(normalizeSource("!!!")).toBe(DIRECT_SOURCE);
  });
});

describe("hosts and keys", () => {
  it("cleans hosts and refuses what is not one", () => {
    expect(cleanHost("WWW.Example.COM.")).toBe("example.com");
    expect(cleanHost("https://m.example.cz/path?q=1")).toBe("example.cz");
    expect(cleanHost("localhost")).toBeNull();
    expect(cleanHost("")).toBeNull();
    expect(channelOfHost("shop.example.cz")).toBe("shop.example.cz");
  });

  it("makes keys without diacritics and at most 60 characters", () => {
    expect(sourceSlug("  Žluťoučký Kůň ")).toBe("zlutoucky-kun");
    expect(sourceSlug("x".repeat(80))).toHaveLength(60);
  });
});

import { describe, expect, it } from "vitest";
import { decodeAttribution, encodeAttribution, attributionFromRequest } from "./attribution";
import { inviteBatchSize, INVITE_BATCH_MAX, INVITE_RESERVE } from "./invite-batch";
import {
  conversion,
  fullLink,
  LINK_SLUG,
  LINK_TARGET_PATHS,
  linkSlug,
  shortLink,
  TRACKED_CHANNEL_KEYS,
  TRACKED_CHANNELS,
} from "./links";
import { normalizeSource } from "./sources";

describe("tracked links", () => {
  it("builds the link with UTM and the short link", () => {
    const link = { channel: "instagram" as const, campaign: "launch", content: "video-boss-employee", code: "ab12cd", target: "/" };
    expect(fullLink("https://gradusgo.com", link)).toBe(
      "https://gradusgo.com/?utm_source=instagram&utm_medium=social&utm_campaign=launch&utm_content=video-boss-employee&utm_id=ab12cd",
    );
    expect(fullLink("https://gradusgo.com", { ...link, content: null, target: "/cenik" })).toBe(
      "https://gradusgo.com/cenik?utm_source=instagram&utm_medium=social&utm_campaign=launch&utm_id=ab12cd",
    );
    expect(shortLink("https://gradusgo.com", "ab12cd")).toBe("https://gradusgo.com/x/ab12cd");
  });

  it("is counted to its own channel and code when a visitor opens it", () => {
    for (const channel of TRACKED_CHANNEL_KEYS) {
      const url = fullLink("https://gradusgo.com", { channel, campaign: "c", content: null, code: "ab12cd", target: "/" });
      const value = attributionFromRequest({ url: new URL(url), referer: null, country: null, userAgent: "Mozilla/5.0" });
      expect(value.channel, channel).toBe(normalizeSource(TRACKED_CHANNELS[channel].source));
      expect(value.linkCode).toBe("ab12cd");
      expect(decodeAttribution(encodeAttribution(value))?.linkCode).toBe("ab12cd");
    }
  });

  it("makes campaign and content keys the database accepts", () => {
    expect(linkSlug("Video Boss → Employee ")).toBe("video-boss-employee");
    expect(linkSlug("Spuštění 1.12.")).toBe("spusteni-1-12");
    expect(linkSlug("---")).toBe("");
    for (const value of ["video-boss-employee", "launch_2026", "a"]) expect(LINK_SLUG.test(value)).toBe(true);
    expect(LINK_SLUG.test("-x")).toBe(false);
    expect(LINK_TARGET_PATHS).toEqual(["/", "/en", "/cenik", "/en/pricing", "/registrace", "/en/register"]);
  });

  it("computes a step of the funnel only when there was something before it", () => {
    expect(conversion(3, 12)).toBe(0.25);
    expect(conversion(1, 0)).toBeNull();
  });
});

describe("the waitlist invitation batch", () => {
  it("is as large as the plan allows today and this month, keeping a reserve", () => {
    expect(inviteBatchSize({ waiting: 500, sentToday: 0, sentThisMonth: 0, plan: "free" })).toBe(INVITE_BATCH_MAX);
    expect(inviteBatchSize({ waiting: 500, sentToday: 50, sentThisMonth: 0, plan: "free" })).toBe(100 - 50 - INVITE_RESERVE);
    expect(inviteBatchSize({ waiting: 500, sentToday: 80, sentThisMonth: 0, plan: "free" })).toBe(0);
    expect(inviteBatchSize({ waiting: 500, sentToday: 0, sentThisMonth: 2_990, plan: "free" })).toBe(0);
    expect(inviteBatchSize({ waiting: 7, sentToday: 0, sentThisMonth: 0, plan: "pro" })).toBe(7);
    expect(inviteBatchSize({ waiting: 0, sentToday: 0, sentThisMonth: 0, plan: "pro" })).toBe(0);
  });
});

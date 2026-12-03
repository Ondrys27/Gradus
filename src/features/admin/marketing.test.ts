import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import cs from "@/locales/cs.json";
import en from "@/locales/en.json";
import { TRACKED_CHANNEL_KEYS, TRACKED_CHANNELS } from "@/features/marketing/attribution/links";
import { DIRECT_SOURCE, normalizeSource } from "@/features/marketing/attribution/sources";
import {
  funnelOf,
  parseMarketingRows,
  parseTrackedLinks,
  parseWaitlistOverview,
  SOURCE_LABEL_KEYS,
  topSources,
  totalOf,
} from "./marketing";

const MIGRATION = readFileSync(
  path.resolve(__dirname, "../../../supabase/migrations/20261231090000_marketing_attribution.sql"),
  "utf8",
);

describe("the numbers of Marketing", () => {
  it("read the database's rows defensively", () => {
    const rows = parseMarketingRows([
      { key: "instagram", clicks: "10", waitlist: 4, confirmed: 3, with_account: 1, accounts: 2, paying: 1 },
      { key: null, clicks: null, waitlist: "x", accounts: -1 },
    ]);
    expect(rows).toEqual([
      { key: "instagram", clicks: 10, waitlist: 4, confirmed: 3, withAccount: 1, accounts: 2, paying: 1 },
      { key: null, clicks: 0, waitlist: 0, confirmed: 0, withAccount: 0, accounts: 0, paying: 0 },
    ]);
    expect(parseMarketingRows(null)).toEqual([]);
    expect(parseTrackedLinks([{ id: "a", code: "ab12cd", channel: "myspace" }])).toEqual([]);
    expect(parseWaitlistOverview([{ total: 9, confirmed: 7, with_account: 2, invited: 1, invitable: 4 }])).toEqual({
      total: 9,
      confirmed: 7,
      withAccount: 2,
      invited: 1,
      invitable: 4,
    });
  });

  it("build the funnel clicks → waitlist → accounts → paying with each step's share", () => {
    const total = totalOf(
      parseMarketingRows([
        { key: "2026-12-01", clicks: 40, waitlist: 8, confirmed: 6, accounts: 4, paying: 1 },
        { key: "2026-12-02", clicks: 0, waitlist: 2, confirmed: 2, accounts: 1, paying: 0 },
      ]),
    );
    expect(funnelOf(total)).toEqual([
      { step: "clicks", value: 40, rate: null },
      { step: "waitlist", value: 10, rate: 0.25 },
      { step: "accounts", value: 5, rate: 0.5 },
      { step: "paying", value: 1, rate: 0.2 },
    ]);
    expect(funnelOf(totalOf([]))[1]).toEqual({ step: "waitlist", value: 0, rate: null });
  });

  it("picks the sources with the most people", () => {
    const rows = parseMarketingRows([
      { key: "direct", waitlist: 1, accounts: 0 },
      { key: "instagram", waitlist: 3, accounts: 2 },
      { key: "facebook", waitlist: 0, accounts: 0, clicks: 9 },
      { key: "google", waitlist: 1, accounts: 1 },
    ]);
    expect(topSources(rows, 2).map((row) => row.key)).toEqual(["instagram", "google"]);
  });

  it("names every channel of the links and the common sources in both languages", () => {
    for (const channel of TRACKED_CHANNEL_KEYS) {
      expect(SOURCE_LABEL_KEYS as readonly string[]).toContain(normalizeSource(TRACKED_CHANNELS[channel].source));
    }
    expect(SOURCE_LABEL_KEYS as readonly string[]).toContain(DIRECT_SOURCE);
    for (const messages of [cs, en]) {
      const sources = (messages as { admin: { marketing: { sources: Record<string, string> } } }).admin.marketing.sources;
      expect(Object.keys(sources).sort()).toEqual([...SOURCE_LABEL_KEYS].sort());
    }
  });

  it("has the same channels as the database allows", () => {
    const list = MIGRATION.match(/channel text not null check \(channel in \(([^)]*)\)\)/)?.[1] ?? "";
    const stored = [...list.matchAll(/'([a-z]+)'/g)].map((match) => match[1]);
    expect(stored).toEqual([...TRACKED_CHANNEL_KEYS]);
  });
});

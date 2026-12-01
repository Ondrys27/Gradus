import { describe, expect, it } from "vitest";
import {
  addDays,
  dayKeyIn,
  EMPTY_OFFER,
  markInstalled,
  markOffered,
  neverOffer,
  offerBlock,
  parseOfferState,
  recordDay,
  snoozeOffer,
  type OfferMoment,
  type OfferState,
} from "./offer";

const used = (...days: string[]): OfferState => days.reduce(recordDay, EMPTY_OFFER);
const phone = (today: string, patch: Partial<OfferMoment> = {}): OfferMoment => ({
  today,
  phone: true,
  standalone: false,
  tutorial: false,
  ...patch,
});

describe("the offer to add Gradus to the home screen", () => {
  it("waits until three days of use are behind", () => {
    expect(offerBlock(used("2026-12-01"), phone("2026-12-01"))).toBe("tooEarly");
    expect(offerBlock(used("2026-12-01", "2026-12-02", "2026-12-03"), phone("2026-12-03"))).toBe("tooEarly");
    const fourth = used("2026-12-01", "2026-12-02", "2026-12-05", "2026-12-09");
    expect(offerBlock(fourth, phone("2026-12-09"))).toBeNull();
  });

  it("counts a day once however often the app is opened", () => {
    const state = used("2026-12-01", "2026-12-01", "2026-12-01", "2026-12-02");
    expect(state.days).toEqual(["2026-12-01", "2026-12-02"]);
  });

  const ready = used("2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04");

  it("never offers on a computer, in the installed app or during the tutorial", () => {
    expect(offerBlock(ready, phone("2026-12-04", { phone: false }))).toBe("notPhone");
    expect(offerBlock(ready, phone("2026-12-04", { standalone: true }))).toBe("installed");
    expect(offerBlock(markInstalled(ready), phone("2026-12-04"))).toBe("installed");
    expect(offerBlock(ready, phone("2026-12-04", { tutorial: true }))).toBe("tutorial");
  });

  it("asks again 30 days after Not now, never after Don't offer again", () => {
    const later = snoozeOffer(ready, "2026-12-04");
    expect(offerBlock(later, phone("2026-12-20"))).toBe("snoozed");
    expect(offerBlock(later, phone("2027-01-02"))).toBe("snoozed");
    expect(offerBlock(later, phone("2027-01-03"))).toBeNull();
    expect(offerBlock(neverOffer(ready), phone("2028-01-01"))).toBe("never");
  });

  it("stays the whole day it is offered, and counts as Not now from the next day when left unanswered", () => {
    const { state, first } = markOffered(ready, "2026-12-04");
    expect(first).toBe(true);
    expect(markOffered(state, "2026-12-04").first).toBe(false);
    expect(offerBlock(state, phone("2026-12-04"))).toBeNull();
    expect(offerBlock(state, phone("2026-12-05"))).toBe("snoozed");
    expect(offerBlock(state, phone("2027-01-03"))).toBeNull();
  });

  it("reads whatever the storage holds without breaking", () => {
    expect(parseOfferState(null)).toEqual(EMPTY_OFFER);
    expect(parseOfferState("{not json")).toEqual(EMPTY_OFFER);
    expect(parseOfferState('{"days":["2026-12-01","x"],"never":"yes","snoozedUntil":5}')).toEqual({
      ...EMPTY_OFFER,
      days: ["2026-12-01"],
    });
  });

  it("counts days in the user's time zone, not UTC", () => {
    // 23:30 UTC on 1 December is already 2 December in Prague.
    const at = new Date("2026-12-01T23:30:00Z");
    expect(dayKeyIn(at, "Europe/Prague")).toBe("2026-12-02");
    expect(dayKeyIn(at, "America/New_York")).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-28", 30)).toBe("2026-04-27");
  });
});

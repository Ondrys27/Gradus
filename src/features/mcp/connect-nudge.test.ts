import { describe, expect, it } from "vitest";
import {
  defaultPlatform,
  lastUsedAt,
  NO_CONNECTION,
  nudgeDue,
  type NudgeFacts,
} from "./connect-nudge";

const ZONE = "Europe/Prague";
const now = new Date("2026-12-24T10:00:00Z");

const skipped: NudgeFacts = {
  onboardingCompletedAt: "2026-12-23T09:00:00Z",
  activeDays: 2,
  connection: NO_CONNECTION,
  shownAt: null,
  dismissedAt: null,
};

describe("nudgeDue", () => {
  it("shows the card once the app was open on a second day", () => {
    expect(nudgeDue(skipped, now, ZONE)).toBe(true);
    expect(nudgeDue({ ...skipped, activeDays: 1 }, now, ZONE)).toBe(false);
  });

  it("waits for the facts and for the wizard", () => {
    expect(nudgeDue({ ...skipped, connection: null }, now, ZONE)).toBe(false);
    expect(nudgeDue({ ...skipped, onboardingCompletedAt: null }, now, ZONE)).toBe(false);
  });

  it("never shows to an account that connected a client, even one it disconnected since", () => {
    expect(
      nudgeDue({ ...skipped, connection: { everConnected: true, active: [] } }, now, ZONE),
    ).toBe(false);
  });

  it("a close hides it for good", () => {
    expect(nudgeDue({ ...skipped, dismissedAt: "2026-12-24T08:00:00Z" }, now, ZONE)).toBe(false);
  });

  it("stays for the day it was first shown and is gone the next day", () => {
    // Shown at 23:30 Prague on the 23rd: still there at 23:50 the same day…
    const shown = { ...skipped, shownAt: "2026-12-23T22:30:00Z" };
    expect(nudgeDue(shown, new Date("2026-12-23T22:50:00Z"), ZONE)).toBe(true);
    // …gone after midnight in Prague, though it is still the 23rd in UTC.
    expect(nudgeDue(shown, new Date("2026-12-23T23:10:00Z"), ZONE)).toBe(false);
  });
});

describe("lastUsedAt", () => {
  it("takes the latest use across the live connections", () => {
    expect(lastUsedAt(NO_CONNECTION)).toBeNull();
    expect(
      lastUsedAt({
        everConnected: true,
        active: [
          { id: "a", clientName: "Claude", lastUsedAt: "2026-12-20T10:00:00Z" },
          { id: "b", clientName: "Other", lastUsedAt: null },
          { id: "c", clientName: "Claude", lastUsedAt: "2026-12-22T10:00:00Z" },
        ],
      }),
    ).toBe("2026-12-22T10:00:00Z");
  });
});

describe("defaultPlatform", () => {
  it("opens the guide on the phone's steps on a phone, on the web otherwise", () => {
    expect(defaultPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("mobile");
    expect(defaultPlatform("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe("mobile");
    expect(defaultPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)")).toBe("web");
    expect(defaultPlatform(null)).toBe("web");
  });
});

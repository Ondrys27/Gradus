import { describe, expect, it } from "vitest";
import { DEFAULT_FEEDBACK_RULES, type FeedbackStatus } from "./feedback-gate";
import { asksAfterMeeting, offersMeetingSurvey } from "./survey-trigger";

const meeting = { id: "m", system_key: "meeting", position: 1 };
const lead = { id: "l", system_key: "lead", position: 0 };
const offer = { id: "o", system_key: "offer", position: 2 };
const custom = { id: "c", system_key: null, position: 3 };

describe("offersMeetingSurvey", () => {
  it("asks when a deal moves on from the meeting stage", () => {
    expect(offersMeetingSurvey(meeting, offer)).toBe(true);
    expect(offersMeetingSurvey(meeting, custom)).toBe(true);
  });

  it("does not ask for other stages, moves back, or no move", () => {
    expect(offersMeetingSurvey(lead, offer)).toBe(false);
    expect(offersMeetingSurvey(meeting, lead)).toBe(false);
    expect(offersMeetingSurvey(meeting, meeting)).toBe(false);
    expect(offersMeetingSurvey(undefined, offer)).toBe(false);
  });
});

describe("asksAfterMeeting", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const moment = { now, openedAt: now.getTime() - 600_000, tutorial: false };
  const status = (patch: Partial<FeedbackStatus> = {}): FeedbackStatus => ({
    createdAt: "2026-08-01T00:00:00Z",
    activeDays: 20,
    records: 9,
    lastSatisfactionAt: null,
    feedbackLastAt: null,
    snoozedUntil: null,
    rules: DEFAULT_FEEDBACK_RULES,
    ...patch,
  });

  it("asks a settled account after its meeting", () => {
    expect(asksAfterMeeting(meeting, offer, status(), moment)).toBe(true);
  });

  it("never asks a new account, nor soon after the last answer, nor in the tutorial", () => {
    expect(asksAfterMeeting(meeting, offer, status({ createdAt: "2026-11-28T00:00:00Z" }), moment)).toBe(false);
    expect(asksAfterMeeting(meeting, offer, status({ feedbackLastAt: "2026-11-20T00:00:00Z" }), moment)).toBe(false);
    expect(asksAfterMeeting(meeting, offer, status(), { ...moment, tutorial: true })).toBe(false);
    expect(asksAfterMeeting(meeting, offer, null, moment)).toBe(false);
  });
});

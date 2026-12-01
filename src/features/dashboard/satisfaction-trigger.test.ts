import { describe, expect, it } from "vitest";
import {
  appOpenedAt,
  DEFAULT_FEEDBACK_RULES,
  feedbackAllowed,
  feedbackBlock,
  feedbackRulesSchema,
  parseFeedbackStatus,
  settleDelay,
  type FeedbackStatus,
} from "./feedback-gate";
import { closeSurvey, surveyDue } from "./satisfaction-trigger";
import { offersMeetingSurvey } from "./survey-trigger";

const NOW = new Date("2026-12-01T12:00:00Z");
const OPENED = NOW.getTime() - 10 * 60_000;
const moment = { now: NOW, openedAt: OPENED, tutorial: false };

/** A settled account: 90 days old, in the app every day, plenty of its own records, never asked. */
const settled = (patch: Partial<FeedbackStatus> = {}): FeedbackStatus => ({
  createdAt: "2026-09-01T12:00:00Z",
  activeDays: 25,
  records: 5,
  lastSatisfactionAt: null,
  feedbackLastAt: null,
  snoozedUntil: null,
  rules: DEFAULT_FEEDBACK_RULES,
  ...patch,
});

describe("who is asked for an opinion", () => {
  it("asks a settled account", () => {
    expect(feedbackBlock(settled(), moment)).toBeNull();
    expect(surveyDue(settled(), moment)).toBe(true);
  });

  it("never asks an account in its first 30 days (Váša on his second visit)", () => {
    expect(feedbackBlock(settled({ createdAt: "2026-11-29T09:00:00Z", activeDays: 2, records: 1 }), moment)).toBe("new");
    expect(feedbackBlock(settled({ createdAt: "2026-11-01T12:00:01Z" }), moment)).toBe("new");
    expect(feedbackBlock(settled({ createdAt: "2026-11-01T12:00:00Z" }), moment)).toBeNull();
    expect(feedbackBlock(settled({ createdAt: null }), moment)).toBe("new");
    expect(feedbackBlock(settled({ createdAt: "nonsense" }), moment)).toBe("new");
  });

  it("needs 10 days with the app open in the last 30", () => {
    expect(feedbackBlock(settled({ activeDays: 9 }), moment)).toBe("inactive");
    expect(feedbackBlock(settled({ activeDays: 10 }), moment)).toBeNull();
  });

  it("needs 5 records of its own", () => {
    expect(feedbackBlock(settled({ records: 4 }), moment)).toBe("fewRecords");
  });

  it("waits 60 days after the last answer or close of any request", () => {
    expect(feedbackBlock(settled({ feedbackLastAt: "2026-10-02T12:00:01Z" }), moment)).toBe("recent");
    expect(feedbackBlock(settled({ feedbackLastAt: "2026-10-02T12:00:00Z" }), moment)).toBeNull();
  });

  it("asks the satisfaction survey at most every 60 days", () => {
    expect(surveyDue(settled({ lastSatisfactionAt: "2026-10-15T00:00:00Z" }), moment)).toBe(false);
    expect(surveyDue(settled({ lastSatisfactionAt: "2026-09-15T00:00:00Z" }), moment)).toBe(true);
  });

  it("keeps a pause of before 32.3", () => {
    expect(feedbackBlock(settled({ snoozedUntil: "2026-12-02T00:00:00Z" }), moment)).toBe("snoozed");
  });

  it("never during the tutorial or in the first two minutes after opening the app", () => {
    expect(feedbackBlock(settled(), { ...moment, tutorial: true })).toBe("tutorial");
    expect(feedbackBlock(settled(), { ...moment, openedAt: NOW.getTime() - 119_000 })).toBe("settling");
    expect(feedbackBlock(settled(), { ...moment, openedAt: NOW.getTime() - 120_000 })).toBeNull();
    expect(settleDelay(settled(), NOW.getTime() - 100_000, NOW.getTime())).toBe(20_000);
    expect(settleDelay(settled(), OPENED, NOW.getTime())).toBe(0);
  });

  it("follows the thresholds of the administration", () => {
    const rules = { ...DEFAULT_FEEDBACK_RULES, min_account_days: 0, min_active_days: 0, min_records: 0 };
    expect(feedbackAllowed(settled({ createdAt: NOW.toISOString(), activeDays: 0, records: 0, rules }), moment)).toBe(true);
    expect(feedbackAllowed(null, moment)).toBe(false);
  });

  it("asks nobody when the status cannot be read", () => {
    expect(parseFeedbackStatus(null)).toBeNull();
    expect(parseFeedbackStatus({ active_days: "x" })?.activeDays).toBe(0);
    const parsed = parseFeedbackStatus({
      created_at: "2026-09-01T12:00:00Z",
      active_days: 12,
      records: 5,
      last_satisfaction_at: null,
      feedback_last_at: null,
      snoozed_until: null,
      rules: { ...DEFAULT_FEEDBACK_RULES, interval_days: 0 },
    });
    // Broken thresholds fall back to the defaults.
    expect(parsed?.rules).toEqual(DEFAULT_FEEDBACK_RULES);
  });

  it("checks the thresholds like valid_feedback_rules()", () => {
    expect(feedbackRulesSchema.safeParse(DEFAULT_FEEDBACK_RULES).success).toBe(true);
    expect(feedbackRulesSchema.safeParse({ ...DEFAULT_FEEDBACK_RULES, min_active_days: 31 }).success).toBe(false);
    expect(feedbackRulesSchema.safeParse({ ...DEFAULT_FEEDBACK_RULES, settle_seconds: 1.5 }).success).toBe(false);
    expect(feedbackRulesSchema.safeParse({ ...DEFAULT_FEEDBACK_RULES, extra: 1 }).success).toBe(false);
  });
});

describe("closeSurvey", () => {
  it("keeps the moment of the close", () => {
    expect(closeSurvey(NOW)).toEqual({ feedbackLastAt: NOW.toISOString() });
  });
});

describe("the survey after a meeting", () => {
  it("is offered only for a deal moving on from the meeting stage", () => {
    const meeting = { id: "m", system_key: "meeting", position: 1 };
    expect(offersMeetingSurvey(meeting, { id: "o", position: 2 })).toBe(true);
    expect(offersMeetingSurvey(meeting, { id: "l", position: 0 })).toBe(false);
  });
});

describe("appOpenedAt", () => {
  it("is a moment in the past", () => {
    expect(appOpenedAt()).toBeLessThanOrEqual(Date.now());
  });
});

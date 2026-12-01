import {
  satisfactionDue,
  type FeedbackMoment,
  type FeedbackStatus,
} from "./feedback-gate";

/**
 * Whether the dashboard shows the satisfaction survey (since 32.3 only to
 * settled accounts, feedback-gate.ts): at least 30 days of the account, 10
 * days with the app open in the last 30, 5 own records, 60 days after the
 * last answer or close of any request for an opinion and after the last
 * satisfaction answer; never in the tutorial or the first 2 minutes.
 */
export function surveyDue(status: FeedbackStatus | null, moment: FeedbackMoment): boolean {
  return satisfactionDue(status, moment);
}

/**
 * What a close does: the moment is kept (profiles.feedback_last_at) and the
 * next request for an opinion, of any kind, waits the whole interval. The
 * daily snooze and the three closes in a row of before 32.3 are gone.
 */
export function closeSurvey(now: Date = new Date()): { feedbackLastAt: string } {
  return { feedbackLastAt: now.toISOString() };
}

/**
 * The conversation with Grady on the website plays once, like a thread in
 * iMessage: the question pops in, Grady writes for a moment, his answer pops
 * in with one button. The visitor presses it, Grady writes again and
 * confirms. Pure timing, so the component only maps a clock to what is on
 * screen and a test can check the order.
 */

export const CHAT_TIMING = {
  /** From the chat coming on screen to the question. */
  question: 350,
  /** From the question to the typing bubble. */
  beforeTyping: 600,
  /** How long Grady writes before the answer, and before the confirmation. */
  typing: 2000,
  /** From the press of the button to the typing bubble. */
  afterPress: 350,
  /** Grady writes a little shorter the second time. */
  typingAfterPress: 1600,
} as const;

/** What the first part of the thread shows `elapsed` ms after it started. */
export type OpeningFrame = {
  question: boolean;
  typing: boolean;
  answer: boolean;
};

export function openingFrameAt(elapsed: number): OpeningFrame {
  const t = CHAT_TIMING;
  const typingFrom = t.question + t.beforeTyping;
  const answerAt = typingFrom + t.typing;
  return {
    question: elapsed >= t.question,
    typing: elapsed >= typingFrom && elapsed < answerAt,
    answer: elapsed >= answerAt,
  };
}

/** The moments the opening changes, for timers. */
export function openingMoments(): number[] {
  const t = CHAT_TIMING;
  const typingFrom = t.question + t.beforeTyping;
  return [t.question, typingFrom, typingFrom + t.typing];
}

/** What follows the press of the button, `sincePress` ms later. */
export type ReplyFrame = {
  typing: boolean;
  confirmation: boolean;
};

export function replyFrameAt(sincePress: number): ReplyFrame {
  const t = CHAT_TIMING;
  const confirmAt = t.afterPress + t.typingAfterPress;
  return {
    typing: sincePress >= t.afterPress && sincePress < confirmAt,
    confirmation: sincePress >= confirmAt,
  };
}

export function replyMoments(): number[] {
  const t = CHAT_TIMING;
  return [t.afterPress, t.afterPress + t.typingAfterPress];
}

/** With reduced motion: the whole opening at once, no writing bubble. */
export const OPENING_AT_ONCE: OpeningFrame = { question: true, typing: false, answer: true };
export const REPLY_AT_ONCE: ReplyFrame = { typing: false, confirmation: true };

import { describe, expect, it } from "vitest";
import {
  CHAT_TIMING,
  openingFrameAt,
  openingMoments,
  replyFrameAt,
  replyMoments,
} from "./chat-script";

describe("the conversation on the website", () => {
  it("shows the question, then Grady writing, then the answer", () => {
    expect(openingFrameAt(0)).toEqual({ question: false, typing: false, answer: false });
    expect(openingFrameAt(CHAT_TIMING.question)).toEqual({
      question: true,
      typing: false,
      answer: false,
    });
    const typingFrom = CHAT_TIMING.question + CHAT_TIMING.beforeTyping;
    expect(openingFrameAt(typingFrom)).toEqual({ question: true, typing: true, answer: false });
    expect(openingFrameAt(typingFrom + CHAT_TIMING.typing - 1).typing).toBe(true);
    expect(openingFrameAt(typingFrom + CHAT_TIMING.typing)).toEqual({
      question: true,
      typing: false,
      answer: true,
    });
  });

  it("lets Grady write about two seconds", () => {
    expect(CHAT_TIMING.typing).toBeGreaterThanOrEqual(1800);
    expect(CHAT_TIMING.typing).toBeLessThanOrEqual(2200);
  });

  it("after the press Grady writes again and then confirms", () => {
    expect(replyFrameAt(0)).toEqual({ typing: false, confirmation: false });
    expect(replyFrameAt(CHAT_TIMING.afterPress)).toEqual({ typing: true, confirmation: false });
    const confirmAt = CHAT_TIMING.afterPress + CHAT_TIMING.typingAfterPress;
    expect(replyFrameAt(confirmAt)).toEqual({ typing: false, confirmation: true });
  });

  it("names every moment something changes, in order", () => {
    const opening = openingMoments();
    expect(opening).toEqual([...opening].sort((a, b) => a - b));
    expect(opening).toHaveLength(3);
    const reply = replyMoments();
    expect(reply).toEqual([...reply].sort((a, b) => a - b));
    expect(reply).toHaveLength(2);
    // Each moment flips at least one flag of the frame before it.
    for (const [index, at] of opening.entries()) {
      const before = openingFrameAt(at - 1);
      const after = openingFrameAt(at);
      expect(after, `moment ${index}`).not.toEqual(before);
    }
  });
});
